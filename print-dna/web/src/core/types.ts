/** 데이터 출처 구분 — 화면의 모든 수치에 이 배지가 붙는다. */
export type Quality = 'LIVE' | 'ESTIMATED' | 'SIMULATION' | 'NONE';

export type PrintStatus =
  | 'idle' | 'heating' | 'printing' | 'paused' | 'completed' | 'error' | 'offline';

export interface Slot {
  id: number;            // 1-based
  material: string;
  color: string;         // #RRGGBB
  hasFilament: boolean;
}

export interface Telemetry {
  status: PrintStatus;
  fileName: string;
  progress: number;        // 0..1
  layer: number;           // 1-based 현재 레이어
  totalLayers: number;
  elapsed: number;         // 초
  remaining: number;       // 초
  nozzleTemp: number; nozzleTarget: number;
  bedTemp: number; bedTarget: number;
  fanPct: number;
  speedMmS: number;
  speedPct: number;
  activeSlot: number;      // 1-based, 0 = 없음
  filamentUsedMm: number;
  errorCode: string;
  pos: [number, number, number];
  /** 좌표의 출처. LIVE 는 프린터가 직접 보고한 경우에만. */
  posQuality: Quality;
  /** 그 외 수치의 출처 */
  quality: Quality;
  /** 프린터가 보낸 상태 문자열 원문 (LIVE 전용) */
  rawStatus?: string;
}

export interface LogEvent {
  t: number;               // epoch ms
  level: 'info' | 'warn' | 'error';
  msg: string;
  quality: Quality;
  /** 프린터가 보낸 상태 문자열 원문 (LIVE 전용) */
  rawStatus?: string;
}

export const emptyTelemetry = (): Telemetry => ({
  status: 'idle', fileName: '', progress: 0, layer: 0, totalLayers: 0,
  elapsed: 0, remaining: 0, nozzleTemp: 24, nozzleTarget: 0, bedTemp: 24, bedTarget: 0,
  fanPct: 0, speedMmS: 0, speedPct: 100, activeSlot: 0, filamentUsedMm: 0, errorCode: '',
  pos: [0, 0, 0], posQuality: 'NONE', quality: 'NONE',
});

/** 서버가 관리하는 프린터 연결 상태. 인증 정보는 포함하지 않는다. */
export interface ConnInfo {
  state: 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'auth_error';
  protocol: string;
  ip: string;
  serialMasked: string;
  name: string;
  firmware: string;
  latencyMs: number;
  lastError: string;
  lastOkAt: number;
  pollMs: number;
  failures: number;
  cameraUrl: string;
}
export interface ServerState { type: 'state'; conn: ConnInfo; telemetry: Telemetry | null; slots: Slot[] | null; }
