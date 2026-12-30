/**
 * Flashforge 5M 계열(AD5X 포함) 로컬 HTTP API 클라이언트 — 읽기 전용.
 *
 * 근거 문서: Parallel-7/flashforge-api-docs (endpoints_ad5x_1.2.1.yaml).
 * 이 파일은 조회용 경로(/detail, /product, /gcodeList, /gcodeThumb)만 호출한다.
 * 프린터를 움직이거나 설정을 바꾸는 /control, /printGcode, /uploadGcode 는 의도적으로 구현하지 않았다.
 *
 * 주의: 문서를 따라 구현했으며, 실제 AD5X 장비로 검증하기 전까지는 "검증됨"으로 표시하지 않는다.
 */
import type { Slot, Telemetry, PrintStatus } from '../../web/src/core/types.ts';

export const HTTP_PORT = 8898;
export interface Creds { ip: string; serialNumber: string; checkCode: string; }

export class FlashforgeError extends Error {
  constructor(message: string, public kind: 'network' | 'timeout' | 'auth' | 'lan_mode' | 'protocol', public code?: number) { super(message); }
}

const CODE_TEXT: Record<number, [FlashforgeError['kind'], string]> = {
  [-1]: ['protocol', '요청 형식 오류 (Parameters is error)'],
  [-2]: ['lan_mode', '프린터의 LAN 전용 모드가 꺼져 있습니다. 프린터 화면에서 LAN 모드를 켜 주세요.'],
  1: ['auth', '시리얼 번호 또는 체크 코드가 프린터와 일치하지 않습니다.'],
};

export class FlashforgeClient {
  constructor(private c: Creds, private timeoutMs = 4000) {}

  private async post(path: string, extra: Record<string, unknown> = {}): Promise<{ json: any; ms: number }> {
    const t0 = performance.now();
    let res: Response;
    try {
      res = await fetch(`http://${this.c.ip}:${HTTP_PORT}${path}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serialNumber: this.c.serialNumber, checkCode: this.c.checkCode, ...extra }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (e: any) {
      if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new FlashforgeError(`응답 시간 초과 (${this.timeoutMs}ms)`, 'timeout');
      throw new FlashforgeError(`프린터에 연결할 수 없습니다: ${e?.cause?.code ?? e?.message ?? e}`, 'network');
    }
    let json: any;
    try { json = await res.json(); } catch { throw new FlashforgeError(`JSON 이 아닌 응답 (HTTP ${res.status})`, 'protocol'); }
    const ms = performance.now() - t0;
    if (typeof json?.code === 'number' && json.code !== 0) {
      const [kind, text] = CODE_TEXT[json.code] ?? ['protocol', `프린터 오류 코드 ${json.code}: ${json.message ?? ''}`];
      throw new FlashforgeError(text, kind, json.code);
    }
    return { json, ms };
  }

  detail() { return this.post('/detail'); }
  product() { return this.post('/product'); }
  gcodeList() { return this.post('/gcodeList'); }
  gcodeThumb(fileName: string) { return this.post('/gcodeThumb', { fileName }); }
}

const STATUS: Record<string, PrintStatus> = {
  ready: 'idle', cancel: 'idle', printing: 'printing', pausing: 'paused', paused: 'paused', pause: 'paused',
  completed: 'completed', error: 'error', heating: 'heating', busy: 'heating', calibrate_doing: 'heating', downloading: 'heating',
};
const num = (v: unknown, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
const hex = (v: unknown) => { const s = String(v ?? '').split(';')[0].trim(); return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toUpperCase() : ''; };

/** /detail 응답 → 공통 Telemetry. 프린터가 주지 않은 값은 지어내지 않고 0/빈 값으로 둔다. */
export function normalizeDetail(d: any): { telemetry: Telemetry; slots: Slot[] | null; firmware: string; name: string; cameraUrl: string } {
  const raw = String(d?.status ?? '');
  let progress = num(d?.printProgress); if (progress > 1) progress /= 100;
  const coord = Array.isArray(d?.coordinate) && d.coordinate.length >= 3 && d.coordinate.every((v: unknown) => typeof v === 'number') ? d.coordinate : null;
  const ms = d?.matlStationInfo;
  let slots: Slot[] | null = null;
  if (num(d?.hasMatlStation) === 1 && Array.isArray(ms?.slotInfos)) {
    slots = ms.slotInfos.map((s: any, i: number) => ({ id: num(s?.slotId, i + 1), material: String(s?.materialName ?? ''), color: hex(s?.materialColor) || '#8A93A0', hasFilament: !!s?.hasFilament }));
  } else if (d?.indepMatlInfo?.materialName) {
    slots = [{ id: 1, material: String(d.indepMatlInfo.materialName), color: hex(d.indepMatlInfo.materialColor) || '#8A93A0', hasFilament: true }];
  }
  const telemetry: Telemetry = {
    status: STATUS[raw] ?? 'idle', rawStatus: raw, fileName: String(d?.printFileName ?? ''), progress,
    layer: num(d?.printLayer), totalLayers: num(d?.targetPrintLayer), elapsed: num(d?.printDuration), remaining: num(d?.estimatedTime),
    nozzleTemp: num(d?.rightTemp, num(d?.leftTemp)), nozzleTarget: num(d?.rightTargetTemp, num(d?.leftTargetTemp)),
    bedTemp: num(d?.platTemp), bedTarget: num(d?.platTargetTemp),
    fanPct: num(d?.coolingFanSpeed), speedMmS: num(d?.currentPrintSpeed), speedPct: num(d?.printSpeedAdjust, 100),
    activeSlot: slots && ms ? num(ms.currentSlot) : slots ? 1 : 0, filamentUsedMm: 0,
    errorCode: String(d?.errorCode ?? ''), pos: coord ? [coord[0], coord[1], coord[2]] : [0, 0, 0],
    posQuality: coord ? 'LIVE' : 'NONE', quality: 'LIVE',
  };
  return { telemetry, slots, firmware: String(d?.firmwareVersion ?? ''), name: String(d?.name ?? ''), cameraUrl: String(d?.cameraStreamUrl ?? '') };
}

const SECRET_KEYS = /^(checkCode|serialNumber|flashRegisterCode|polarRegisterCode|macAddr|sn|token|password)$/i;
/** 디버그 화면용: 인증/식별 정보를 가린 사본 */
export function maskSecrets(v: any): any {
  if (Array.isArray(v)) return v.map(maskSecrets);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET_KEYS.test(k) && x ? '••••' + String(x).slice(-2) : maskSecrets(x)]));
  return v;
}
export const maskSerial = (s: string) => (s.length > 4 ? '••••' + s.slice(-4) : '••••');
