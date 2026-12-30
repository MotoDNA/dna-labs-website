import { useRef } from 'react';
import { useApp } from '../store/useApp';
import { getPrinter, IMPLEMENTED_PROTOCOLS, PRINTERS, PROTOCOL_LABEL } from '../core/printers';
import { sim } from '../sim/engine';
import { Btn, Card, fmtDur, mmToG, Seg, Toggle } from './parts';
import { gcodeOffset } from '../twin/layout';
import { FEATURES } from '../gcode/features';
import { clearStl, loadStl } from '../twin/stl';

const MATERIALS = ['PLA', 'PLA-CF', 'PETG', 'PETG-CF', 'ABS', 'ASA', 'TPU', 'SILK'];
export const SAMPLE = { url: '/samples/dna-helix-tower.gcode', name: 'dna-helix-tower.gcode' };

export function PrinterCard() {
  const printerId = useApp(s => s.printerId);
  const setPrinter = useApp(s => s.setPrinter);
  const p = getPrinter(printerId);
  const brands = [...new Set(PRINTERS.map(x => x.brand))];
  return (
    <Card title="프린터">
      <select aria-label="프린터 기종" value={printerId} onChange={e => setPrinter(e.target.value)}
        className="h-9 w-full rounded-md border border-line bg-panel2 px-2 text-[13px] text-ink">
        {brands.map(b => <optgroup key={b} label={b}>{PRINTERS.filter(x => x.brand === b).map(x => <option key={x.id} value={x.id}>{x.brand} {x.model}</option>)}</optgroup>)}
      </select>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px]">
        <dt className="text-mute">출력 크기</dt><dd className="num text-right">{p.volume.join(' × ')} mm</dd>
        <dt className="text-mute">구동 방식</dt><dd className="text-right">{p.kinematics === 'corexy' ? 'CoreXY · 베드 Z 이동' : '베드 Y 이동 (베드슬링어)'}</dd>
        <dt className="text-mute">멀티컬러</dt><dd className="text-right">{p.slots > 1 ? `${p.mmuName} · ${p.slots}색` : '단색'}</dd>
        <dt className="text-mute">실제 연결</dt>
        <dd className="text-right">{PROTOCOL_LABEL[p.protocol]}<br /><span className={IMPLEMENTED_PROTOCOLS.includes(p.protocol) ? 'text-warn' : 'text-dim'}>{IMPLEMENTED_PROTOCOLS.includes(p.protocol) ? '구현됨 · 실기 검증 전' : '준비 중 (시뮬레이션만 가능)'}</span></dd>
      </dl>
    </Card>
  );
}

export function FileCard() {
  const print = useApp(s => s.print);
  const loading = useApp(s => s.loading);
  const printerId = useApp(s => s.printerId);
  const input = useRef<HTMLInputElement>(null);
  const mode = useApp(s => s.mode); const match = useApp(s => s.match); const liveFile = useApp(s => (s.mode === 'live' ? s.telemetry.fileName : ''));
  const stlName = useApp(s => s.stlName);
  const off = gcodeOffset(getPrinter(printerId), print);
  const total = print ? print.meta.filamentMm.reduce((a, b) => a + b, 0) : 0;
  return (
    <Card title="출력 파일">
      {print ? (
        <>
          <div className="truncate text-[13px] font-medium" title={print.fileName}>{print.fileName}</div>
          {mode === 'live' && liveFile && <p className="mt-1 truncate text-[11px] text-mute" title={liveFile}>프린터 출력 중: <span className={match === 'ok' ? 'text-ok' : 'text-warn'}>{liveFile}</span></p>}
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px]">
            <dt className="text-mute">레이어</dt><dd className="num text-right">{print.layerCount} · {print.meta.layerHeight} mm</dd>
            <dt className="text-mute">크기</dt><dd className="num text-right">{(print.meta.bbox[3] - print.meta.bbox[0]).toFixed(0)} × {(print.meta.bbox[4] - print.meta.bbox[1]).toFixed(0)} × {print.meta.bbox[5].toFixed(1)} mm</dd>
            <dt className="text-mute">예상 시간</dt><dd className="text-right">{fmtDur(print.meta.slicerTime || print.meta.totalTime)}<span className="text-dim"> {print.meta.slicerTime ? '슬라이서' : '경로 계산'}</span></dd>
            <dt className="text-mute">필라멘트</dt><dd className="num text-right">{(total / 1000).toFixed(2)} m · {mmToG(total).toFixed(1)} g</dd>
            <dt className="text-mute">압출 경로</dt><dd className="num text-right">{print.segCount.toLocaleString()}</dd>
            <dt className="text-mute">색 교체</dt><dd className="num text-right">{print.toolChanges.length}회</dd>
          </dl>
          {off.recentered && <p className="mt-2 rounded border border-warn/40 bg-warn/10 px-2 py-1 text-[10.5px] leading-snug text-warn">이 파일의 좌표가 선택한 기종의 베드와 맞지 않아 베드 중앙으로 옮겨 표시합니다.</p>}
          <details className="mt-2 text-[11px]">
            <summary className="cursor-pointer text-mute hover:text-ink">경로 구성</summary>
            <ul className="mt-1.5 space-y-1">
              {FEATURES.map((f, i) => print.meta.featureMm[i] > 0 && (
                <li key={f.key} className="flex items-center gap-2"><span className="h-2 w-2 rounded-sm" style={{ background: f.color }} /><span className="flex-1">{f.label}</span><span className="num text-mute">{(print.meta.featureMm[i] / 1000).toFixed(1)} m</span></li>
              ))}
              <li className="flex justify-between text-mute"><span>리트랙션</span><span className="num">{print.meta.retractions.toLocaleString()}회</span></li>
            </ul>
          </details>
        </>
      ) : <p className="text-xs text-mute">불러온 파일이 없습니다.</p>}
      {loading.active && <div className="mt-2 h-1 overflow-hidden rounded bg-line"><div className="h-full bg-cyan transition-[width] duration-200" style={{ width: `${Math.round(loading.pct * 100)}%` }} /></div>}
      {loading.error && <p className="mt-2 text-[11px] leading-snug text-err">{loading.error}</p>}
      <div className="mt-2.5 flex gap-1.5">
        <Btn className="flex-1" onClick={() => input.current?.click()} disabled={loading.active}>파일 열기</Btn>
        <Btn className="flex-1" onClick={() => sim.load(SAMPLE)} disabled={loading.active}>샘플</Btn>
      </div>
      <p className="mt-1.5 text-[10.5px] text-dim">.gcode · .g · .gx · 슬라이싱된 .3mf · .stl(완성 형상 미리보기)</p>
      {stlName && <p className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-mute"><span className="truncate">STL 미리보기: {stlName}</span><button type="button" className="shrink-0 text-cyan underline" onClick={clearStl}>지우기</button></p>}
      <input ref={input} type="file" accept=".gcode,.g,.gx,.gco,.3mf,.stl,.txt" hidden onChange={e => { const f = e.target.files?.[0]; if (f) { if (/\.stl$/i.test(f.name)) loadStl(f).catch(() => useApp.getState().log('STL 파일을 읽지 못했습니다.', 'error')); else sim.load({ file: f }); } e.target.value = ''; }} />
    </Card>
  );
}

export function SlotsCard() {
  const slots = useApp(s => s.slots);
  const setSlot = useApp(s => s.setSlot);
  const active = useApp(s => s.telemetry.activeSlot);
  const print = useApp(s => s.print);
  const mode = useApp(s => s.mode);
  const p = getPrinter(useApp(s => s.printerId));
  return (
    <Card title={p.slots > 1 ? `필라멘트 · ${p.mmuName}` : '필라멘트'}>
      <ul className="space-y-1.5">
        {slots.map((s, i) => {
          const mm = print?.meta.filamentMm[i] ?? 0; const on = active === s.id;
          return (
            <li key={s.id} className={`flex items-center gap-2 rounded-md border px-2 py-1.5 transition-colors ${on ? 'border-cyan/60 bg-cyan/[0.07]' : 'border-line'}`}>
              <span className="num w-3 text-[11px] text-mute">{s.id}</span>
              <input type="color" aria-label={`슬롯 ${s.id} 색상`} value={s.color} disabled={mode !== 'simulation'} onChange={e => setSlot(s.id, { color: e.target.value.toUpperCase() })} className="h-6 w-6 shrink-0" />
              <select aria-label={`슬롯 ${s.id} 재질`} value={s.material} disabled={mode !== 'simulation'} onChange={e => setSlot(s.id, { material: e.target.value })} className="h-7 min-w-0 flex-1 rounded border border-transparent bg-transparent text-xs hover:border-line">
                {[...new Set([s.material, ...MATERIALS])].map(m => <option key={m} value={m} className="bg-panel2">{m}</option>)}
              </select>
              <span className="num text-[11px] text-mute">{mm > 0 ? `${mmToG(mm).toFixed(1)} g` : '—'}</span>
              {on && <span className="h-1.5 w-1.5 rounded-full bg-cyan" title="사용 중" />}
            </li>
          );
        })}
      </ul>
      {print && print.meta.toolsUsed.some(t => t >= slots.length) && <p className="mt-2 text-[10.5px] leading-snug text-warn">이 파일은 선택한 기종의 슬롯 수보다 많은 색을 사용합니다.</p>}
    </Card>
  );
}

export function ViewCard() {
  const v = useApp(s => s.view); const setView = useApp(s => s.setView);
  return (
    <Card title="3D 뷰어">
      <div className="space-y-2">
        <Seg value={v.colorMode} onChange={colorMode => setView({ colorMode })} options={[{ v: 'filament', label: '필라멘트 색' }, { v: 'feature', label: '경로 종류' }, { v: 'layer', label: '레이어' }]} />
        <Seg value={v.renderMode} onChange={renderMode => setView({ renderMode })} options={[{ v: 'solid', label: '실사' }, { v: 'wire', label: '와이어' }, { v: 'path', label: '압출 경로' }]} />
        {v.colorMode === 'feature' && (
          <ul className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10.5px] text-mute">{FEATURES.slice(1).map(f => <li key={f.key} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: f.color }} />{f.label}</li>)}</ul>
        )}
        <div className="pt-1">
          <Toggle label="완성 형상 미리보기 (반투명)" on={v.ghost} onChange={ghost => setView({ ghost })} />
          <Toggle label="이동 경로 표시" on={v.travel} onChange={travel => setView({ travel })} />
          <Toggle label="헤드 추적 카메라" on={v.follow} onChange={follow => setView({ follow })} />
          <Toggle label="출력물만 보기" on={v.objectOnly} onChange={objectOnly => setView({ objectOnly })} />
          <Toggle label="프린터 프레임" on={v.showFrame} onChange={showFrame => setView({ showFrame })} />
        </div>
        <label className="flex items-center gap-2 text-xs text-ink/85">
          <span className="shrink-0">프레임 투명도</span>
          <input type="range" min={0.08} max={1} step={0.02} value={v.frameOpacity} disabled={!v.showFrame || v.objectOnly} onChange={e => setView({ frameOpacity: +e.target.value })} className="min-w-0 flex-1" />
        </label>
      </div>
    </Card>
  );
}
