/**
 * 실제 프린터 데이터 ↔ 3D 트윈 동기화.
 *
 * 프린터가 직접 알려 주는 것(LIVE): 상태, 진행률, 현재 레이어, 온도, (지원 시) 헤드 좌표.
 * 프린터가 알려 주지 않는 것: "지금 이 순간 레이어의 어느 지점을 그리고 있는지".
 *  → 같은 G-code 파일을 분석한 결과에서 [현재 레이어의 시작~끝] 구간 안으로 위치를 좁히고,
 *    진행률과 시계로 그 안의 위치를 추정한다. 이렇게 만든 값은 반드시 ESTIMATED 로 표시한다.
 */
import { useApp } from '../store/useApp';
import type { ConnInfo, ServerState, Telemetry } from '../core/types';
import { layerEndTime, layerStartTime, poseAt, twin, type Pose } from '../sim/playback';
import { sim } from '../sim/engine';
import { getPrinter } from '../core/printers';

export const baseName = (s: string) => {
  let n = s.split(/[\\/]/).pop()!.toLowerCase().trim();
  for (let i = 0; i < 3; i++) n = n.replace(/\.(gcode|3mf|gx|g|gco)$/i, '');
  return n;
};
export const sameFile = (a: string, b: string) => !!a && !!b && baseName(a) === baseName(b);

let server: Telemetry | null = null;
let est = 0, lastUi = 0, lastTemp = 0, lastStatus = '', lastSlot = -1;
const pose: Pose = { move: 0, x: 0, y: 0, z: 0, printed: 0, layer: 0, tool: 0, speed: 0, extruding: false };

/** 서버에서 새 상태가 올 때마다 호출 */
export function onServerState(m: ServerState) {
  const st = useApp.getState();
  const live = (m.conn.state === 'connected' || m.conn.state === 'reconnecting') && !!m.telemetry;
  const patch: { conn: ConnInfo; mode?: 'live' | 'simulation' } = { conn: m.conn };
  if (live && st.mode !== 'live') { sim.reset(false); patch.mode = 'live'; est = 0; lastStatus = ''; lastSlot = -1; st.set({ temps: [], logs: [] }); st.log(`프린터 연결됨: ${m.conn.name || m.conn.ip}`, 'info', 'LIVE'); }
  if (!live && st.mode === 'live') { patch.mode = 'simulation'; server = null; st.log('프린터 연결 해제 — 시뮬레이션 모드로 전환', 'warn', 'SIMULATION'); st.set(patch); sim.reset(false); return; }
  st.set(patch);
  if (!live) return;
  server = m.telemetry!;
  if (m.slots?.length) st.set({ slots: m.slots });   // 프린터가 알려 준 색·재질을 우선 적용
  if (server.status !== lastStatus) { lastStatus = server.status; st.log(`프린터 상태: ${server.rawStatus || server.status}`, server.status === 'error' || server.status === 'offline' ? 'error' : 'info', 'LIVE'); }
  if (server.activeSlot !== lastSlot) { if (lastSlot > 0 && server.activeSlot > 0) st.log(`필라멘트 슬롯 ${server.activeSlot} 사용`, 'info', 'LIVE'); lastSlot = server.activeSlot; }
  if (server.errorCode && server.status === 'error') st.log(`오류 코드 ${server.errorCode}`, 'error', 'LIVE');
}

function tick(dt: number) {
  const st = useApp.getState();
  if (st.mode !== 'live' || !server) return;
  const t = server, print = st.print;
  const matched = !!print && sameFile(print.fileName, t.fileName);
  const active = t.status === 'printing' || t.status === 'paused' || t.status === 'completed';
  let posQuality = t.posQuality, pos = t.pos, estimated = false;

  if (matched && print && active) {
    const total = print.meta.totalTime;
    if (t.status === 'completed') est = total;
    else {
      const L = Math.min(Math.max(t.layer, 1), print.layerCount);
      const lo = layerStartTime(print, L), hi = layerEndTime(print, L);
      const target = Math.min(hi, Math.max(lo, t.progress * total));
      if (t.status === 'printing') {
        // G-code 시간을 프린터 자체 시계(경과+남은 시간)에 맞춰 흐르게 한다
        const printerTotal = t.elapsed + t.remaining;
        est += dt * (printerTotal > 30 ? total / printerTotal : 1);
      }
      if (est < lo || est > hi) est = t.layer >= 1 ? (est > hi ? Math.max(lo, hi - 0.05) : target) : target;
      else if (target > est) est += (target - est) * Math.min(1, dt * 0.4);
    }
    poseAt(print, est, pose);
    twin.printed = t.status === 'completed' ? print.segCount : pose.printed;
    twin.layer = pose.layer; twin.tool = Math.max(0, t.activeSlot - 1); twin.extruding = t.status === 'printing' && pose.extruding;
    estimated = true;
    if (t.posQuality !== 'LIVE') { pos = [pose.x, pose.y, pose.z]; posQuality = 'ESTIMATED'; }
  } else {
    twin.printed = 0; twin.layer = 0; twin.extruding = false; twin.tool = Math.max(0, t.activeSlot - 1);
    if (t.posQuality !== 'LIVE') { const p = getPrinter(st.printerId); pos = p.origin === 'center' ? [0, 0, 0] : [p.volume[0] / 2, p.volume[1] / 2, 0]; pos[2] = 20; }
  }
  // 헤드: LIVE 좌표가 있으면 그대로(폴링 간격 사이만 부드럽게 보간), 없으면 추정 위치
  const k = t.posQuality === 'LIVE' ? Math.min(1, dt * 6) : 1;
  for (let i = 0; i < 3; i++) twin.head[i] += (pos[i] - twin.head[i]) * k;

  const now = performance.now();
  if (now - lastTemp > 1000) { lastTemp = now; st.pushTemp({ t: Date.now(), n: t.nozzleTemp, b: t.bedTemp, nt: t.nozzleTarget, bt: t.bedTarget }); }
  if (now - lastUi > 200) {
    lastUi = now;
    st.set({
      telemetry: { ...t, pos: [twin.head[0], twin.head[1], twin.head[2]], posQuality },
      match: !t.fileName ? 'idle' : !print ? 'nofile' : !matched ? 'mismatch' : t.totalLayers && Math.abs(t.totalLayers - print.layerCount) > 1 ? 'layers' : 'ok',
      twinQuality: estimated ? 'ESTIMATED' : 'NONE',
    });
  }
}

let started = false;
export function startLive() {
  if (started) return; started = true;
  let last = performance.now();
  const loop = (now: number) => { tick(Math.min(0.25, (now - last) / 1000)); last = now; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  let ws: WebSocket | null = null, retry = 1000;
  const open = () => {
    try { ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`); } catch { return; }
    ws.onopen = () => { retry = 1000; useApp.getState().set({ serverOnline: true }); };
    ws.onmessage = ev => { try { const m = JSON.parse(ev.data); if (m.type === 'state') onServerState(m); } catch { /* 형식 오류 무시 */ } };
    ws.onclose = () => {
      const st = useApp.getState();
      if (st.serverOnline) st.set({ serverOnline: false });
      if (st.mode === 'live') onServerState({ type: 'state', conn: { ...st.conn, state: 'disconnected', lastError: 'PRINT DNA 서버와의 연결이 끊겼습니다.' }, telemetry: null, slots: null });
      retry = Math.min(15000, retry * 1.6); setTimeout(open, retry);
    };
    ws.onerror = () => ws?.close();
  };
  open();
}

export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: `서버 응답 오류 (${r.status})` }));
  if (!r.ok && !('ok' in j)) throw new Error(j.error ?? `서버 응답 오류 (${r.status})`);
  return j;
}
