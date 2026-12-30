import { useApp } from '../store/useApp';
import { loadPrint } from '../gcode/load';
import { poseAt, twin, layerStartTime, type Pose } from './playback';
import type { ParsedPrint } from '../gcode/parser';
import { getPrinter } from '../core/printers';

/**
 * 시뮬레이션 엔진. 실제 프린터 제어 코드와 완전히 분리되어 있으며 네트워크로 아무것도 보내지 않는다.
 * 여기서 만든 값은 모두 SIMULATION 으로 표시된다.
 */
const S = {
  t: 0,                 // 출력 시작 후 시뮬레이션 시간(초)
  phase: 'idle' as 'idle' | 'heating' | 'printing' | 'paused' | 'completed' | 'error',
  before: 'printing' as 'heating' | 'printing',
  nozzle: 24, bed: 24, nozzleTarget: 0, bedTarget: 0,
  lastUi: 0, lastTemp: 0, lastTool: -1, lastLayerLogged: 0, tcIndex: 0, error: '',
  pose: { move: 0, x: 0, y: 0, z: 0, printed: 0, layer: 0, tool: 0, speed: 0, extruding: false } as Pose,
  speedSmooth: 0,
};
const NOZZLE = 220, BED = 60;

/** 프린터 프로필 기준 대기 위치(G-code 좌표) */
function parkPos(): [number, number, number] {
  const p = getPrinter(useApp.getState().printerId);
  return p.origin === 'center' ? [0, p.volume[1] / 2 - 10, 0] : [p.volume[0] / 2, p.volume[1] - 10, 0];
}

function resetTwin(print: ParsedPrint | null) {
  const pk = parkPos();
  twin.head = [pk[0], pk[1], print ? 10 : 30]; twin.printed = 0; twin.layer = 0; twin.tool = 0; twin.extruding = false;
}

function pushUi(force = false) {
  if (useApp.getState().mode !== 'simulation') return;
  const now = performance.now();
  const st = useApp.getState(); const print = st.print;
  if (now - S.lastTemp > 1000) { S.lastTemp = now; st.pushTemp({ t: Date.now(), n: S.nozzle, b: S.bed, nt: S.nozzleTarget, bt: S.bedTarget }); }
  if (!force && now - S.lastUi < 200) return;
  S.lastUi = now;
  const total = print?.meta.totalTime ?? 0;
  const printing = S.phase === 'printing' || S.phase === 'paused' || S.phase === 'completed' || (S.phase === 'error' && S.t > 0);
  st.set({
    telemetry: {
      status: S.phase, fileName: print?.fileName ?? '', progress: total ? Math.min(1, S.t / total) : 0,
      layer: printing ? Math.max(1, S.pose.layer) : 0, totalLayers: print?.layerCount ?? 0,
      elapsed: S.t, remaining: Math.max(0, total - S.t),
      nozzleTemp: S.nozzle, nozzleTarget: S.nozzleTarget, bedTemp: S.bed, bedTarget: S.bedTarget,
      fanPct: S.phase === 'printing' ? (S.pose.layer <= 1 ? 0 : 100) : 0,
      speedMmS: S.phase === 'printing' ? S.speedSmooth : 0, speedPct: 100,
      activeSlot: print ? twin.tool + 1 : 0,
      filamentUsedMm: print ? (print.meta.filamentMm.reduce((a, b) => a + b, 0) * twin.printed) / Math.max(1, print.segCount) : 0,
      errorCode: S.error, pos: [twin.head[0], twin.head[1], twin.head[2]], posQuality: 'SIMULATION', quality: 'SIMULATION',
    },
  });
}

function applyPose(print: ParsedPrint) {
  poseAt(print, S.t, S.pose);
  twin.head[0] = S.pose.x; twin.head[1] = S.pose.y; twin.head[2] = S.pose.z;
  twin.printed = S.pose.printed; twin.layer = S.pose.layer; twin.tool = S.pose.tool; twin.extruding = S.pose.extruding;
}

function tick(dtReal: number) {
  const st = useApp.getState(); const print = st.print;
  if (st.mode !== 'simulation') return;
  const rate = st.simSpeed;
  // 온도 모델(1차 지연). 예열은 배속의 영향을 일부만 받게 해서 과정이 보이도록 한다.
  const hr = Math.min(rate, 40);
  const k = (target: number, cur: number, tau: number) => cur + (Math.max(target, 24) - cur) * (1 - Math.exp(-dtReal * hr / tau));
  S.nozzle = k(S.nozzleTarget, S.nozzle, S.nozzleTarget > S.nozzle ? 22 : 90) + (S.nozzleTarget ? (Math.random() - 0.5) * 0.12 : 0);
  S.bed = k(S.bedTarget, S.bed, S.bedTarget > S.bed ? 45 : 400) + (S.bedTarget ? (Math.random() - 0.5) * 0.05 : 0);

  if (S.phase === 'heating' && print) {
    if (S.nozzle > NOZZLE - 3 && S.bed > BED - 2) { S.phase = 'printing'; st.log('예열 완료 — 출력 시작'); }
  } else if (S.phase === 'printing' && print) {
    S.t = Math.min(print.meta.totalTime, S.t + dtReal * rate);
    applyPose(print);
    S.speedSmooth += (S.pose.speed - S.speedSmooth) * Math.min(1, dtReal * 8);
    // 이벤트: 필라멘트 교체
    const tcs = print.toolChanges;
    while (S.tcIndex < tcs.length && tcs[S.tcIndex].move <= S.pose.move) {
      const tc = tcs[S.tcIndex++];
      if (tc.tool >= 0 && rate <= 120) { const sl = st.slots[tc.tool]; st.log(`필라멘트 교체 → 슬롯 ${tc.tool + 1}${sl ? ` (${sl.material})` : ''} · 레이어 ${Math.max(1, tc.layer)}`); }
    }
    const step = Math.max(1, Math.round(print.layerCount / 10));
    if (S.pose.layer >= S.lastLayerLogged + step) { S.lastLayerLogged = S.pose.layer - (S.pose.layer % step); st.log(`레이어 ${S.pose.layer} / ${print.layerCount}`); }
    if (S.t >= print.meta.totalTime) {
      S.phase = 'completed'; S.nozzleTarget = 0; S.bedTarget = 0; twin.printed = print.segCount; twin.extruding = false;
      const pk = parkPos(); twin.head[0] = pk[0]; twin.head[1] = pk[1]; twin.head[2] = Math.min(print.meta.bbox[5] + 10, getPrinter(st.printerId).volume[2]);
      st.log('출력 완료'); pushUi(true);
    }
  }
  pushUi();
}

let started = false;
export function startEngine() {
  if (started) return; started = true;
  let last = performance.now();
  const loop = (now: number) => { const dt = Math.min(0.1, (now - last) / 1000); last = now; tick(dt); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  // 탭이 백그라운드일 때도 시간은 흐르도록 보조 타이머
  setInterval(() => { const now = performance.now(); if (now - last > 500) { const dt = Math.min(2, (now - last) / 1000); last = now; tick(dt); } }, 500);
}

export const sim = {
  async load(input: { file: File } | { url: string; name: string }) {
    const st = useApp.getState();
    st.set({ loading: { active: true, pct: 0, error: '' } });
    try {
      const print = await loadPrint(input, pct => useApp.getState().set({ loading: { active: true, pct, error: '' } }));
      sim.reset(false);
      // 슬라이서가 기록한 색/재질이 있으면 슬롯에 반영
      const slots = useApp.getState().slots.map((s, i) => ({ ...s, color: print.meta.colors[i] ?? s.color, material: print.meta.materials[i] ?? s.material }));
      useApp.getState().set({ print, slots, loading: { active: false, pct: 1, error: '' } });
      // 아주 큰 파일은 반투명 미리보기가 그리는 양을 두 배로 만들므로 기본으로 끈다
      useApp.getState().setView(print.segCount > 400_000 ? { scrubLayer: null, ghost: false } : { scrubLayer: null });
      resetTwin(print);
      st.log(`파일 분석 완료: ${print.fileName} · ${print.layerCount} 레이어 · ${print.segCount.toLocaleString()} 압출 경로`);
      pushUi(true);
      return print;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      useApp.getState().set({ loading: { active: false, pct: 0, error: msg } });
      st.log(msg, 'error');
      return null;
    }
  },
  start() {
    const st = useApp.getState(); if (!st.print) return;
    sim.reset(false);
    S.phase = 'heating'; S.nozzleTarget = NOZZLE; S.bedTarget = BED;
    st.setView({ scrubLayer: null });
    st.log(`가상 출력 시작: ${st.print.fileName}`); pushUi(true);
  },
  pause() { if (S.phase === 'printing' || S.phase === 'heating') { S.before = S.phase; S.phase = 'paused'; twin.extruding = false; useApp.getState().log('일시정지'); pushUi(true); } },
  resume() { if (S.phase === 'paused') { S.phase = S.before; useApp.getState().log('재개'); pushUi(true); } },
  reset(log = true) {
    S.t = 0; S.phase = 'idle'; S.nozzleTarget = 0; S.bedTarget = 0; S.tcIndex = 0; S.lastLayerLogged = 0; S.error = ''; S.speedSmooth = 0;
    S.pose.layer = 0; resetTwin(useApp.getState().print);
    if (log) useApp.getState().log('시뮬레이션 초기화'); pushUi(true);
  },
  /** 진행률(0..1)로 이동 — 시뮬레이션 전용 */
  seek(progress: number) {
    const st = useApp.getState(); const print = st.print; if (!print) return;
    if (S.phase === 'idle' || S.phase === 'heating' || S.phase === 'completed') { S.phase = 'paused'; S.before = 'printing'; S.nozzleTarget = NOZZLE; S.bedTarget = BED; S.nozzle = NOZZLE; S.bed = BED; }
    S.t = Math.max(0, Math.min(1, progress)) * print.meta.totalTime;
    applyPose(print);
    S.tcIndex = print.toolChanges.findIndex(tc => tc.move > S.pose.move); if (S.tcIndex < 0) S.tcIndex = print.toolChanges.length;
    S.lastLayerLogged = S.pose.layer;
    pushUi(true);
  },
  seekLayer(layer: number) { const p = useApp.getState().print; if (p) sim.seek((layerStartTime(p, layer) + 0.001) / p.meta.totalTime); },
  finish() { const p = useApp.getState().print; if (!p) return; sim.seek(1); S.phase = 'printing'; },
  /** 가상 오류 — 실제 장비의 오류 코드가 아님을 코드에 명시한다 */
  injectError(kind: 'clog' | 'runout' | 'thermal') {
    if (S.phase !== 'printing' && S.phase !== 'heating' && S.phase !== 'paused') return;
    const map = { clog: ['SIM-E01', '노즐 막힘(가상)'], runout: ['SIM-E02', '필라멘트 소진(가상)'], thermal: ['SIM-E03', '온도 이상(가상)'] } as const;
    S.error = map[kind][0]; S.phase = 'error'; twin.extruding = false;
    if (kind === 'thermal') S.nozzleTarget = 0;
    useApp.getState().log(`오류 ${map[kind][0]}: ${map[kind][1]}`, 'error'); pushUi(true);
  },
  clearError() { if (S.phase === 'error') { S.error = ''; S.nozzleTarget = NOZZLE; S.bedTarget = BED; S.phase = 'paused'; S.before = S.t > 0 ? 'printing' : 'heating'; useApp.getState().log('오류 해제 — 일시정지 상태'); pushUi(true); } },
};
