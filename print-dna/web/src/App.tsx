import { useEffect, useRef, useState } from 'react';
import { useApp, type CamPreset, type ViewMode } from './store/useApp';
import { sim, startEngine } from './sim/engine';
import { Viewer } from './twin/Viewer';
import { TopBar } from './ui/TopBar';
import { FileCard, PrinterCard, SAMPLE, SlotsCard, ViewCard } from './ui/LeftPanel';
import { AlertCard, ProgressCard, SimCard, TelemetryCard } from './ui/RightPanel';
import { LogCard, TempChart, TimelineCard } from './ui/BottomPanel';
import { QBadge } from './ui/parts';
import { Settings } from './ui/Settings';
import { startLive } from './live/sync';

const CAMS: { v: CamPreset; label: string }[] = [{ v: 'iso', label: '사선' }, { v: 'front', label: '정면' }, { v: 'side', label: '측면' }, { v: 'top', label: '상단' }];

function ViewerPane() {
  const box = useRef<HTMLDivElement>(null);
  const view = useApp(s => s.view); const setView = useApp(s => s.setView);
  const mode = useApp(s => s.mode);
  const loading = useApp(s => s.loading);
  const posQ = useApp(s => s.telemetry.posQuality);
  const twinQ = useApp(s => s.twinQuality); const match = useApp(s => s.match); const printerCam = useApp(s => s.conn.cameraUrl);
  const camUrl = view.cameraUrl || printerCam;
  const cam = (name: CamPreset) => setView({ camPreset: { name, n: view.camPreset.n + 1 } });
  const full = () => { if (document.fullscreenElement) document.exitFullscreen(); else box.current?.requestFullscreen?.(); };
  const showTwin = view.viewMode !== 'camera', showCam = view.viewMode !== 'twin';
  return (
    <div ref={box} className="viewer-bg relative flex h-full min-h-0 w-full overflow-hidden lg:rounded-lg lg:border lg:border-line">
      {showTwin && <div className="relative min-w-0 flex-1"><Viewer /></div>}
      {showCam && (
        <div className={`relative grid min-w-0 flex-1 place-items-center bg-black ${showTwin ? 'border-l border-line' : ''}`}>
          {camUrl
            ? <img src={camUrl} alt="프린터 카메라 화면" className="h-full w-full object-contain" />
            : <p className="max-w-[240px] px-4 text-center text-xs leading-relaxed text-mute">연결된 카메라가 없습니다.<br />설정에서 카메라 주소(MJPEG)를 입력하세요.</p>}
          <span className="absolute left-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] tracking-wider text-mute">CAMERA</span>
        </div>
      )}
      <div className="pointer-events-none absolute left-2 top-2 flex items-center gap-1.5">
        {mode === 'simulation' && <span className="rounded border border-cyan/60 bg-bg/70 px-1.5 py-1 text-[10px] font-bold tracking-[0.12em] text-cyan backdrop-blur">SIMULATION</span>}
        {mode === 'live' && <span className="flex items-center gap-1 rounded bg-bg/70 px-1.5 py-1 text-[10px] text-mute backdrop-blur">상태 <QBadge q="LIVE" />{twinQ !== 'NONE' && <>적층 <QBadge q={twinQ} /></>}{posQ !== 'NONE' && <>헤드 <QBadge q={posQ} /></>}</span>}
      </div>
      <div className="absolute right-2 top-2 flex flex-wrap justify-end gap-1">
        <div className="flex rounded-md border border-line bg-bg/70 p-0.5 backdrop-blur">
          {([['twin', '3D'], ['split', '분할'], ['camera', '카메라']] as [ViewMode, string][]).map(([v, l]) => (
            <button key={v} type="button" aria-pressed={view.viewMode === v} onClick={() => setView({ viewMode: v })} className={`min-h-7 rounded px-2 text-[11px] ${view.viewMode === v ? 'bg-cyan/15 text-cyan' : 'text-mute hover:text-ink'}`}>{l}</button>
          ))}
        </div>
        <button type="button" onClick={full} aria-label="전체 화면" className="grid h-8 w-8 place-items-center rounded-md border border-line bg-bg/70 text-mute backdrop-blur hover:text-ink">
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
        </button>
      </div>
      {showTwin && (
        <div className="absolute bottom-2 left-2 flex gap-1 rounded-md border border-line bg-bg/70 p-0.5 backdrop-blur">
          {CAMS.map(c => <button key={c.v} type="button" onClick={() => cam(c.v)} className="min-h-7 rounded px-2 text-[11px] text-mute hover:bg-white/5 hover:text-ink">{c.label}</button>)}
          <button type="button" onClick={() => { setView({ follow: false }); cam('iso'); }} className="min-h-7 rounded px-2 text-[11px] text-mute hover:bg-white/5 hover:text-ink" title="카메라 초기화">초기화</button>
        </div>
      )}
      {mode === 'live' && showTwin && match !== 'ok' && match !== 'idle' && (
        <div className="pointer-events-none absolute inset-x-0 top-12 flex justify-center px-3">
          <p className="max-w-md rounded-md border border-warn/50 bg-bg/85 px-3 py-2 text-center text-[11px] leading-snug text-warn backdrop-blur">
            {match === 'nofile' ? '프린터가 출력 중인 파일의 G-code 가 없어 적층 과정을 그릴 수 없습니다. 왼쪽 "파일 열기"로 슬라이서에서 만든 같은 파일을 올려 주세요.'
              : match === 'mismatch' ? '불러온 파일 이름이 프린터가 출력 중인 파일과 다릅니다. 같은 파일을 올려 주세요.'
              : '파일 이름은 같지만 레이어 수가 프린터와 다릅니다. 다시 슬라이스한 파일일 수 있어 적층 표시가 실제와 다를 수 있습니다.'}
          </p>
        </div>
      )}
      {loading.active && (
        <div className="absolute inset-0 grid place-items-center bg-bg/60 backdrop-blur-sm">
          <div className="w-56 text-center"><div className="text-xs text-mute">G-code 분석 중 <span className="num text-ink">{Math.round(loading.pct * 100)}%</span></div><div className="mt-2 h-1 overflow-hidden rounded bg-line"><div className="h-full bg-cyan" style={{ width: `${loading.pct * 100}%` }} /></div></div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [settings, setSettings] = useState(false);
  useEffect(() => { startEngine(); startLive(); if (!useApp.getState().print) sim.load(SAMPLE); }, []);
  return (
    <div className="flex h-full flex-col">
      <TopBar onSettings={() => setSettings(true)} />
      {/* 데스크톱: 좌 · 중앙(3D+하단) · 우 / 모바일: 3D 를 위에 크게, 나머지는 카드 */}
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:grid lg:grid-cols-[272px_minmax(0,1fr)_292px] lg:grid-rows-[minmax(0,1fr)_auto] lg:gap-2 lg:overflow-hidden lg:p-2">
        <div className="sticky top-0 z-10 h-[46svh] shrink-0 border-b border-line lg:static lg:border-0 lg:col-start-2 lg:row-start-1 lg:h-auto"><ViewerPane /></div>
        <aside className="order-3 space-y-2 p-2 lg:order-none lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:overflow-y-auto lg:p-0 lg:pr-0.5">
          <PrinterCard /><FileCard /><SlotsCard /><ViewCard />
        </aside>
        <aside className="order-2 space-y-2 p-2 pb-0 lg:order-none lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:overflow-y-auto lg:p-0 lg:pr-0.5">
          <AlertCard /><ProgressCard /><SimCard /><TelemetryCard />
        </aside>
        <section className="order-4 grid gap-2 p-2 pt-0 lg:order-none lg:col-start-2 lg:row-start-2 lg:h-[178px] lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)] lg:p-0">
          <TimelineCard /><div className="flex h-40 min-h-0 lg:h-auto"><LogCard /></div><TempChart />
        </section>
      </main>
      {settings && <Settings onClose={() => setSettings(false)} />}
    </div>
  );
}
