import { useMemo } from 'react';
import { useApp } from '../store/useApp';
import { sim } from '../sim/engine';
import { layerOfMove } from '../sim/playback';
import { Btn, Card, fmtTime, QBadge } from './parts';

/** 시간축 위의 필라멘트 색 구간 */
function useToolSpans() {
  const print = useApp(s => s.print);
  return useMemo(() => {
    if (!print || !print.meta.totalTime) return [];
    const T = print.meta.totalTime; const spans: { a: number; b: number; tool: number }[] = [];
    let last = 0, tool = print.moveTool[0] ?? 0;
    for (const tc of print.toolChanges) {
      if (tc.tool < 0) continue;
      const t = (tc.move > 0 ? print.moveT[tc.move - 1] : 0) / T;
      if (t > last) spans.push({ a: last, b: t, tool });
      last = t; tool = tc.tool;
    }
    spans.push({ a: last, b: 1, tool });
    // 화면 폭보다 촘촘한 구간은 합쳐서 그린다
    return spans.filter(s => s.b - s.a > 0.0004 || s.tool !== 0);
  }, [print]);
}

export function TimelineCard() {
  const print = useApp(s => s.print);
  const t = useApp(s => s.telemetry);
  const slots = useApp(s => s.slots);
  const scrub = useApp(s => s.view.scrubLayer);
  const setView = useApp(s => s.setView);
  const mode = useApp(s => s.mode);
  const spans = useToolSpans();
  const next = useMemo(() => {
    if (!print) return null;
    const cur = t.progress * print.meta.totalTime;
    const tc = print.toolChanges.find(c => c.tool >= 0 && (c.move > 0 ? print.moveT[c.move - 1] : 0) > cur);
    return tc ? { tool: tc.tool, in: print.moveT[Math.max(0, tc.move - 1)] - cur, layer: Math.max(1, layerOfMove(print, tc.move)) } : null;
  }, [print, Math.floor(t.progress * 400)]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = print?.layerCount ?? 0;
  const shown = scrub ?? t.layer;
  return (
    <Card title="타임라인" right={<QBadge q={t.quality} />} className="min-w-0">
      <div className="relative">
        <div className="relative h-2.5 overflow-hidden rounded-sm bg-line" aria-hidden>
          {spans.map((s, i) => <span key={i} className="absolute inset-y-0" style={{ left: `${s.a * 100}%`, width: `${Math.max(0.15, (s.b - s.a) * 100)}%`, background: slots[s.tool]?.color ?? '#8A93A0' }} />)}
          <span className="absolute inset-y-0 right-0 bg-bg/70" style={{ left: `${t.progress * 100}%` }} />
        </div>
        <input type="range" aria-label="출력 진행 위치" min={0} max={1} step={0.0005} value={t.progress} disabled={!print || mode !== 'simulation'}
          onChange={e => sim.seek(+e.target.value)} className="absolute inset-x-0 top-[3px] w-full !bg-transparent" />
      </div>
      <div className="num mt-2 flex justify-between text-[11px] text-mute">
        <span>{fmtTime(t.elapsed)}</span>
        <span className="font-sans">{next ? <>다음 색 교체: <span className="inline-block h-2 w-2 rounded-full align-middle" style={{ background: slots[next.tool]?.color }} /> 슬롯 {next.tool + 1} · 레이어 {next.layer} · {fmtTime(next.in)} 후</> : print ? '남은 색 교체 없음' : ''}</span>
        <span>-{fmtTime(t.remaining)}</span>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <span className="shrink-0 text-[11px] text-mute">레이어 탐색</span>
        <input type="range" aria-label="레이어 탐색" min={1} max={Math.max(1, total)} step={1} value={Math.max(1, shown)} disabled={!print}
          onChange={e => setView({ scrubLayer: +e.target.value })} className="min-w-0 flex-1" />
        <span className="num w-[68px] shrink-0 text-right text-[12px]">{shown} <span className="text-dim">/ {total}</span></span>
        <Btn active={scrub == null} disabled={!print} onClick={() => setView({ scrubLayer: null })} title="현재 출력 위치를 따라갑니다">현재 위치</Btn>
      </div>
      {scrub != null && <p className="mt-1.5 text-[10.5px] text-warn">레이어 {scrub}까지만 표시 중 — 실제 진행과 다른 화면입니다.</p>}
    </Card>
  );
}

export function LogCard() {
  const logs = useApp(s => s.logs);
  return (
    <Card title="이벤트 로그" className="flex min-h-0 min-w-0 flex-col [&>div]:min-h-0 [&>div]:flex-1 [&>div]:overflow-y-auto">
      {logs.length === 0 ? <p className="text-xs text-dim">기록 없음</p> : (
        <ul className="space-y-1 text-[11px] leading-snug">
          {logs.map((l, i) => (
            <li key={logs.length - i} className="flex gap-2">
              <span className="num shrink-0 text-dim">{new Date(l.t).toLocaleTimeString('en-GB')}</span>
              <span className={l.level === 'error' ? 'text-err' : l.level === 'warn' ? 'text-warn' : 'text-ink/85'}>{l.msg}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function TempChart() {
  const temps = useApp(s => s.temps);
  const q = useApp(s => s.telemetry.quality);
  const W = 300, H = 96, max = 260;
  const path = (k: 'n' | 'b' | 'nt' | 'bt') => temps.map((p, i) => `${i ? 'L' : 'M'}${((i / Math.max(1, temps.length - 1)) * W).toFixed(1)},${(H - (Math.min(max, p[k]) / max) * H).toFixed(1)}`).join('');
  const last = temps[temps.length - 1];
  return (
    <Card title="온도 변화" right={<QBadge q={q} />} className="min-w-0">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-24 w-full" role="img" aria-label="노즐과 베드 온도 그래프">
        {[50, 100, 150, 200, 250].map(v => <line key={v} x1="0" x2={W} y1={H - (v / max) * H} y2={H - (v / max) * H} stroke="#1e2228" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
        {temps.length > 1 && <>
          <path d={path('nt')} fill="none" stroke="#ff8a3d" strokeOpacity=".35" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          <path d={path('bt')} fill="none" stroke="#4e8be8" strokeOpacity=".35" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          <path d={path('n')} fill="none" stroke="#ff8a3d" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
          <path d={path('b')} fill="none" stroke="#4e8be8" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
        </>}
      </svg>
      <div className="num mt-1 flex gap-4 text-[11px]">
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 bg-[#ff8a3d]" /><span className="font-sans text-mute">노즐</span> {last ? last.n.toFixed(0) : '—'}°C</span>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 bg-[#4e8be8]" /><span className="font-sans text-mute">베드</span> {last ? last.b.toFixed(0) : '—'}°C</span>
        
      </div>
    </Card>
  );
}
