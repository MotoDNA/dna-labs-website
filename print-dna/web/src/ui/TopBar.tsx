import { useApp } from '../store/useApp';
import { getPrinter } from '../core/printers';
import { STATUS } from './parts';

export function TopBar({ onSettings }: { onSettings: () => void }) {
  const printerId = useApp(s => s.printerId);
  const mode = useApp(s => s.mode);
  const status = useApp(s => s.telemetry.status);
  const conn = useApp(s => s.conn);
  const p = getPrinter(printerId);
  const st = STATUS[status];
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-panel px-3 sm:px-4">
      <div className="flex items-center gap-2">
        <svg viewBox="0 0 64 64" className="h-6 w-6" aria-hidden><path d="M22 8c0 13 20 11 20 24S22 43 22 56M42 8c0 13-20 11-20 24s20 11 20 24" fill="none" stroke="#00e5ff" strokeWidth="5" strokeLinecap="round" /><path d="M26 20h12M26 44h12" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" /></svg>
        <span className="text-[15px] font-bold tracking-[0.14em]">PRINT <span className="text-cyan">DNA</span></span>
      </div>
      <div className="hidden h-5 w-px bg-line sm:block" />
      <div className="hidden min-w-0 truncate text-xs text-mute sm:block">{p.brand} <span className="text-ink">{p.model}</span></div>
      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        {mode === 'simulation' ? (
          <span className="rounded border border-cyan/60 bg-cyan/10 px-2 py-1 text-[10px] font-bold tracking-[0.12em] text-cyan" title="실제 프린터에 연결되지 않은 가상 데이터입니다">SIMULATION</span>
        ) : (
          <span className={`flex items-center gap-1.5 text-xs ${conn.state === 'connected' ? 'text-ok' : 'text-warn'}`} title={conn.lastError || `${conn.ip} · 펌웨어 ${conn.firmware}`}><span className={`h-1.5 w-1.5 rounded-full ${conn.state === 'connected' ? 'bg-ok' : 'bg-warn animate-pulse'}`} />{conn.state === 'connected' ? <>LIVE <span className="num hidden text-mute sm:inline">{conn.latencyMs}ms</span></> : '재연결 중'}</span>
        )}
        <span className={`flex items-center gap-1.5 text-xs font-medium ${st.cls}`}><span className={`h-1.5 w-1.5 rounded-full ${st.dot} ${status === 'printing' ? 'animate-pulse' : ''}`} />{st.label}</span>
        <button type="button" onClick={onSettings} aria-label="설정" className="grid h-9 w-9 place-items-center rounded-md border border-line text-mute transition-colors hover:border-dim hover:text-ink">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
        </button>
      </div>
    </header>
  );
}
