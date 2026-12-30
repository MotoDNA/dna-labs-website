import { create } from 'zustand';
import type { ParsedPrint } from '../gcode/parser';
import { emptyTelemetry, type ConnInfo, type LogEvent, type Quality, type Slot, type Telemetry } from '../core/types';
import { DEMO_SLOTS, getPrinter } from '../core/printers';

export type ColorMode = 'filament' | 'feature' | 'layer';
export type RenderMode = 'solid' | 'wire' | 'path';
export type CamPreset = 'iso' | 'front' | 'side' | 'top';
export type ViewMode = 'twin' | 'camera' | 'split';

export interface View {
  frameOpacity: number; showFrame: boolean; objectOnly: boolean; follow: boolean;
  colorMode: ColorMode; renderMode: RenderMode; ghost: boolean; travel: boolean;
  /** null = 실시간 진행을 따라감, 숫자 = 해당 레이어까지만 표시 */
  scrubLayer: number | null;
  camPreset: { name: CamPreset; n: number };
  viewMode: ViewMode; cameraUrl: string;
}

export interface TempPoint { t: number; n: number; b: number; nt: number; bt: number; }

interface AppState {
  mode: 'simulation' | 'live';
  printerId: string;
  slots: Slot[];
  print: ParsedPrint | null;
  loading: { active: boolean; pct: number; error: string };
  telemetry: Telemetry;
  simSpeed: number;
  logs: LogEvent[];
  temps: TempPoint[];
  view: View;
  /** PRINT DNA 서버(실제 연결 담당)와 통신 가능한지 */
  serverOnline: boolean;
  conn: ConnInfo;
  /** 프린터가 출력 중인 파일과 불러온 G-code 의 일치 여부 */
  match: 'idle' | 'nofile' | 'mismatch' | 'layers' | 'ok';
  /** 3D 적층 표시의 출처 */
  twinQuality: Quality;
  stlName: string;
  set: (p: Partial<AppState>) => void;
  setView: (p: Partial<View>) => void;
  setSlot: (id: number, p: Partial<Slot>) => void;
  setPrinter: (id: string) => void;
  log: (msg: string, level?: LogEvent['level'], quality?: Quality) => void;
  pushTemp: (p: TempPoint) => void;
}

const saved = (() => { try { return JSON.parse(localStorage.getItem('printdna') || '{}'); } catch { return {}; } })();
const persist = (s: AppState) => { try { localStorage.setItem('printdna', JSON.stringify({ printerId: s.printerId, cameraUrl: s.view.cameraUrl })); } catch { /* 저장 불가 환경 */ } };

const slotsFor = (id: string): Slot[] => DEMO_SLOTS.slice(0, Math.max(1, getPrinter(id).slots)).map(s => ({ ...s }));

export const useApp = create<AppState>((set, get) => ({
  mode: 'simulation',
  printerId: saved.printerId || 'ff-ad5x',
  slots: slotsFor(saved.printerId || 'ff-ad5x'),
  print: null,
  loading: { active: false, pct: 0, error: '' },
  telemetry: emptyTelemetry(),
  simSpeed: 30,
  logs: [],
  temps: [],
  view: {
    frameOpacity: 1, showFrame: true, objectOnly: false, follow: false, colorMode: 'filament', renderMode: 'solid',
    ghost: true, travel: false, scrubLayer: null, camPreset: { name: 'iso', n: 0 }, viewMode: 'twin', cameraUrl: saved.cameraUrl || '',
  },
  serverOnline: false,
  conn: { state: 'disconnected', protocol: '', ip: '', serialMasked: '', name: '', firmware: '', latencyMs: 0, lastError: '', lastOkAt: 0, pollMs: 1000, failures: 0, cameraUrl: '' },
  match: 'idle',
  twinQuality: 'NONE',
  stlName: '',
  set: p => set(p),
  setView: p => { set(s => ({ view: { ...s.view, ...p } })); persist(get()); },
  setSlot: (id, p) => set(s => ({ slots: s.slots.map(x => (x.id === id ? { ...x, ...p } : x)) })),
  setPrinter: id => { set({ printerId: id, slots: slotsFor(id) }); persist(get()); },
  log: (msg, level = 'info', quality) => set(s => ({ logs: [{ t: Date.now(), level, msg, quality: quality ?? (s.mode === 'simulation' ? 'SIMULATION' : 'LIVE') }, ...s.logs].slice(0, 300) })),
  pushTemp: p => set(s => ({ temps: [...s.temps.slice(-359), p] })),
}));
