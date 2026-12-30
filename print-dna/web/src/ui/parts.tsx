import type { ReactNode } from 'react';
import type { Quality, PrintStatus } from '../core/types';

export const fmtTime = (s: number) => {
  if (!isFinite(s) || s <= 0) return '0:00';
  s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`;
};
export const fmtDur = (s: number) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? `${h}시간 ${m}분` : `${m}분`; };
/** 1.75mm 필라멘트 길이(mm) → 무게(g). 밀도는 PLA 1.24 g/cm³ 기준의 근사값 */
export const mmToG = (mm: number, density = 1.24) => (mm * Math.PI * 0.875 ** 2 * density) / 1000;

const Q: Record<Quality, { cls: string; tip: string }> = {
  LIVE: { cls: 'text-ok border-ok/50 bg-ok/10', tip: '프린터에서 직접 받은 값' },
  ESTIMATED: { cls: 'text-warn border-warn/50 bg-warn/10', tip: 'G-code 를 바탕으로 계산한 추정값' },
  SIMULATION: { cls: 'text-cyan border-cyan/50 bg-cyan/10', tip: '시뮬레이션이 만든 가상 값' },
  NONE: { cls: 'text-dim border-line', tip: '데이터 없음' },
};
export function QBadge({ q, className = '' }: { q: Quality; className?: string }) {
  if (q === 'NONE') return null;
  return <span title={Q[q].tip} className={`inline-flex items-center rounded-sm border px-1 py-px text-[9px] font-semibold tracking-[0.08em] leading-none ${Q[q].cls} ${className}`}>{q === 'SIMULATION' ? 'SIM' : q === 'ESTIMATED' ? 'EST' : q}</span>;
}

export const STATUS: Record<PrintStatus, { label: string; cls: string; dot: string }> = {
  idle: { label: '대기', cls: 'text-mute', dot: 'bg-dim' },
  heating: { label: '예열 중', cls: 'text-warn', dot: 'bg-warn' },
  printing: { label: '출력 중', cls: 'text-ok', dot: 'bg-ok' },
  paused: { label: '일시정지', cls: 'text-warn', dot: 'bg-warn' },
  completed: { label: '출력 완료', cls: 'text-cyan', dot: 'bg-cyan' },
  error: { label: '오류', cls: 'text-err', dot: 'bg-err' },
  offline: { label: '연결 끊김', cls: 'text-err', dot: 'bg-err' },
};

export function Card({ title, right, children, className = '' }: { title?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-line bg-panel ${className}`}>
      {title && (
        <header className="flex items-center justify-between px-3 pt-2.5 pb-1.5">
          <h2 className="text-[11px] font-semibold tracking-[0.06em] text-mute">{title}</h2>
          {right}
        </header>
      )}
      <div className="px-3 pb-3">{children}</div>
    </section>
  );
}

export function Btn({ children, onClick, active, disabled, tone = 'default', className = '', title }: { children: ReactNode; onClick?: () => void; active?: boolean; disabled?: boolean; tone?: 'default' | 'primary' | 'danger'; className?: string; title?: string }) {
  const t = tone === 'primary' ? 'bg-cyan text-black border-cyan hover:bg-cyan/85 font-semibold'
    : tone === 'danger' ? 'border-err/50 text-err hover:bg-err/10'
    : active ? 'border-cyan/70 text-cyan bg-cyan/10' : 'border-line text-ink/85 hover:border-dim hover:bg-white/[0.04]';
  return <button type="button" title={title} aria-pressed={active} onClick={onClick} disabled={disabled} className={`min-h-8 rounded-md border px-2.5 text-xs transition-colors duration-150 active:scale-[0.98] ${t} ${className}`}>{children}</button>;
}

export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex min-h-8 w-full items-center justify-between gap-2 text-left text-xs text-ink/85">
      <span>{label}</span>
      <span className={`relative h-[18px] w-8 shrink-0 rounded-full transition-colors duration-150 ${on ? 'bg-cyan' : 'bg-[#2a2f37]'}`}>
        <span className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-bg transition-transform duration-150 ${on ? 'translate-x-[16px]' : 'translate-x-[2px]'}`} />
      </span>
    </button>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-md border border-line p-0.5" role="radiogroup">
      {options.map(o => (
        <button key={o.v} type="button" role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)}
          className={`min-h-7 flex-1 rounded-[5px] px-1.5 text-[11px] transition-colors duration-150 ${value === o.v ? 'bg-cyan/15 text-cyan' : 'text-mute hover:text-ink'}`}>{o.label}</button>
      ))}
    </div>
  );
}

export function Stat({ label, value, unit, q, sub }: { label: string; value: ReactNode; unit?: string; q?: Quality; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-[10.5px] text-mute">{label}{q && <QBadge q={q} />}</div>
      <div className="num mt-0.5 truncate text-[17px] leading-tight text-ink">{value}{unit && <span className="ml-0.5 text-[11px] text-mute">{unit}</span>}</div>
      {sub && <div className="num text-[10.5px] text-dim">{sub}</div>}
    </div>
  );
}
