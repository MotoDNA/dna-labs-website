import { useApp } from '../store/useApp';
import { sim } from '../sim/engine';
import { Btn, Card, fmtTime, QBadge, Stat, STATUS } from './parts';

export function ProgressCard() {
  const t = useApp(s => s.telemetry);
  const pct = t.progress * 100; const st = STATUS[t.status];
  return (
    <Card>
      <div className="flex items-end justify-between pt-3">
        <div>
          <div className="flex items-center gap-1.5 text-[10.5px] text-mute">진행률 <QBadge q={t.quality} /></div>
          <div className="num text-[34px] font-semibold leading-none tracking-tight">{pct.toFixed(1)}<span className="ml-0.5 text-base text-mute">%</span></div>
        </div>
        <div className={`text-xs font-medium ${st.cls}`}>{st.label}</div>
      </div>
      <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${t.status === 'error' ? 'bg-err' : t.status === 'paused' ? 'bg-warn' : 'bg-cyan'}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Stat label="레이어" value={t.layer} sub={`/ ${t.totalLayers}`} />
        <Stat label="남은 시간" value={fmtTime(t.remaining)} />
        <Stat label="경과" value={fmtTime(t.elapsed)} />
      </div>
    </Card>
  );
}

function TempBar({ label, cur, target, max }: { label: string; cur: number; target: number; max: number }) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="text-[10.5px] text-mute">{label}</span>
        <span className="num text-[17px]">{cur.toFixed(0)}<span className="text-[11px] text-mute">°C</span><span className="ml-1.5 text-[11px] text-dim">/ {target ? target.toFixed(0) : '—'}</span></span>
      </div>
      <div className="relative mt-1 h-1 rounded-full bg-line">
        <div className="h-full rounded-full bg-warn" style={{ width: `${Math.min(100, (cur / max) * 100)}%` }} />
        {target > 0 && <span className="absolute top-[-2px] h-2 w-px bg-ink" style={{ left: `${Math.min(100, (target / max) * 100)}%` }} />}
      </div>
    </div>
  );
}

export function TelemetryCard() {
  const t = useApp(s => s.telemetry);
  return (
    <Card title="상태" right={<QBadge q={t.quality} />}>
      <div className="space-y-2.5">
        <TempBar label="노즐" cur={t.nozzleTemp} target={t.nozzleTarget} max={300} />
        <TempBar label="베드" cur={t.bedTemp} target={t.bedTarget} max={120} />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Stat label="속도" value={t.speedMmS.toFixed(0)} unit="mm/s" />
        <Stat label="팬" value={t.fanPct} unit="%" />
        <Stat label="사용량" value={t.quality === 'LIVE' ? '—' : (t.filamentUsedMm / 1000).toFixed(2)} unit={t.quality === 'LIVE' ? '' : 'm'} />
      </div>
      <div className="mt-3 border-t border-line pt-2.5">
        <div className="flex items-center gap-1.5 text-[10.5px] text-mute">헤드 좌표 <QBadge q={t.posQuality} /></div>
        <div className="num mt-1 grid grid-cols-3 gap-2 text-[13px]">
          {(['X', 'Y', 'Z'] as const).map((a, i) => <div key={a}><span className="mr-1 text-mute">{a}</span>{t.pos[i].toFixed(a === 'Z' ? 2 : 1)}</div>)}
        </div>
      </div>
    </Card>
  );
}

export function AlertCard() {
  const t = useApp(s => s.telemetry);
  if (t.status !== 'error' && !t.errorCode) return null;
  return (
    <section role="alert" className="rounded-lg border border-err/60 bg-err/10 p-3">
      <div className="flex items-center justify-between text-xs font-semibold text-err"><span>오류 {t.errorCode}</span><QBadge q={t.quality} /></div>
      <p className="mt-1 text-[11px] leading-snug text-ink/80">출력이 멈췄습니다. 원인을 확인한 뒤 오류를 해제하세요.</p>
      {t.quality === 'SIMULATION' && <Btn className="mt-2 w-full" tone="danger" onClick={sim.clearError}>오류 해제</Btn>}
    </section>
  );
}

const SPEEDS = [1, 5, 30, 120, 600];
export function SimCard() {
  const status = useApp(s => s.telemetry.status);
  const has = useApp(s => !!s.print);
  const speed = useApp(s => s.simSpeed);
  const set = useApp(s => s.set);
  const mode = useApp(s => s.mode);
  if (mode !== 'simulation') return null;
  const running = status === 'printing' || status === 'heating';
  return (
    <Card title="시뮬레이션 제어" right={<QBadge q="SIMULATION" />} className="border-cyan/30">
      <div className="flex gap-1.5">
        {status === 'idle' || status === 'completed'
          ? <Btn tone="primary" className="flex-1" disabled={!has} onClick={sim.start}>{status === 'completed' ? '다시 출력' : '가상 출력 시작'}</Btn>
          : status === 'paused'
            ? <Btn tone="primary" className="flex-1" onClick={sim.resume}>재개</Btn>
            : <Btn className="flex-1" disabled={!running} onClick={sim.pause}>일시정지</Btn>}
        <Btn disabled={status === 'idle'} onClick={() => sim.reset()}>초기화</Btn>
      </div>
      <div className="mt-2.5 text-[10.5px] text-mute">배속</div>
      <div className="mt-1 flex gap-1">
        {SPEEDS.map(s => <Btn key={s} active={speed === s} className="flex-1 px-0" onClick={() => set({ simSpeed: s })}><span className="num">{s}×</span></Btn>)}
      </div>
      <div className="mt-2.5 text-[10.5px] text-mute">가상 이벤트</div>
      <div className="mt-1 grid grid-cols-2 gap-1">
        <Btn disabled={!running && status !== 'paused'} onClick={() => sim.injectError('clog')}>노즐 막힘</Btn>
        <Btn disabled={!running && status !== 'paused'} onClick={() => sim.injectError('runout')}>필라멘트 소진</Btn>
        <Btn disabled={!running && status !== 'paused'} onClick={() => sim.injectError('thermal')}>온도 이상</Btn>
        <Btn disabled={!has || status === 'completed'} onClick={sim.finish}>바로 완료</Btn>
      </div>
      <p className="mt-2 text-[10.5px] leading-snug text-dim">이 버튼들은 화면 속 가상 프린터만 움직입니다. 실제 장비에는 아무 명령도 보내지 않습니다.</p>
    </Card>
  );
}
