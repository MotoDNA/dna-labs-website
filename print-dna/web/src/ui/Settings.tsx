import { useEffect, useState } from 'react';
import { useApp } from '../store/useApp';
import { api } from '../live/sync';
import { getPrinter, IMPLEMENTED_PROTOCOLS, PROTOCOL_LABEL } from '../core/printers';
import { Btn, fmtDur } from './parts';

const TABS = [['conn', '프린터 연결'], ['camera', '카메라'], ['history', '출력 이력'], ['debug', '디버그']] as const;
type Tab = (typeof TABS)[number][0];
const field = 'h-9 w-full rounded-md border border-line bg-panel2 px-2 text-[13px] placeholder:text-dim';

function Connection() {
  const conn = useApp(s => s.conn); const online = useApp(s => s.serverOnline);
  const p = getPrinter(useApp(s => s.printerId));
  const [ip, setIp] = useState(conn.ip); const [sn, setSn] = useState(''); const [code, setCode] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [busy, setBusy] = useState('');
  const [found, setFound] = useState<{ ip: string; name: string; serialMasked: string }[] | null>(null);
  const [poll, setPoll] = useState(conn.pollMs);
  useEffect(() => { setPoll(conn.pollMs); }, [conn.pollMs]);
  const run = async (name: string, fn: () => Promise<void>) => { setBusy(name); setMsg(null); try { await fn(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } setBusy(''); };
  const body = { ip: ip.trim(), serialNumber: sn.trim(), checkCode: code.trim() };
  const supported = IMPLEMENTED_PROTOCOLS.includes(p.protocol);
  const connected = conn.state !== 'disconnected';
  const stateText = { disconnected: '연결 안 됨', connecting: '연결 중…', connected: '연결됨', reconnecting: '재연결 시도 중', auth_error: '인증 실패' }[conn.state];

  if (!online) return (
    <div className="space-y-2 text-xs leading-relaxed text-ink/80">
      <p className="rounded-md border border-warn/40 bg-warn/10 p-2.5 text-warn">PRINT DNA 서버가 실행되고 있지 않습니다. 지금은 시뮬레이션만 사용할 수 있습니다.</p>
      <p>실제 프린터와 연결하려면 프린터와 같은 Wi-Fi 에 있는 PC(Mac)에서 서버를 실행해야 합니다. 방법은 README 의 "실제 프린터 연결"을 참고하세요.</p>
      <pre className="num overflow-x-auto rounded-md border border-line bg-bg p-2 text-[11px]">cd print-dna{'\n'}npm run start</pre>
    </div>
  );
  if (!supported) return <p className="rounded-md border border-line bg-panel2 p-2.5 text-xs leading-relaxed text-ink/80"><b>{p.brand} {p.model}</b> 의 연결 방식({PROTOCOL_LABEL[p.protocol]})은 아직 준비 중입니다. 이 기종은 현재 시뮬레이션과 G-code 재생만 지원합니다. 실제 연결은 Flashforge AD5X / Adventurer 5M 계열부터 지원합니다.</p>;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between rounded-md border border-line bg-panel2 px-2.5 py-2 text-xs">
        <span className={conn.state === 'connected' ? 'text-ok' : conn.state === 'disconnected' ? 'text-mute' : 'text-warn'}>● {stateText}</span>
        {connected && <span className="num text-mute">{conn.ip} · {conn.serialMasked}{conn.state === 'connected' && ` · ${conn.latencyMs}ms`}</span>}
      </div>
      {conn.lastError && <p className="text-[11px] leading-snug text-err">{conn.lastError}</p>}
      {conn.state === 'connected' && <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px]"><dt className="text-mute">이름</dt><dd className="text-right">{conn.name || '—'}</dd><dt className="text-mute">펌웨어</dt><dd className="num text-right">{conn.firmware || '—'}</dd></dl>}
      <p className="rounded-md border border-warn/30 bg-warn/[0.07] p-2 text-[10.5px] leading-snug text-warn">이 연결 기능은 공개된 통신 문서를 따라 만들었으며, 실제 장비에서의 동작은 아직 검증 전입니다. 조회(읽기)만 하며 프린터를 조작하거나 설정을 바꾸지 않습니다.</p>

      <div className="flex gap-1.5">
        <Btn className="flex-1" disabled={!!busy} onClick={() => run('find', async () => { const r = await api('/api/discover', {}); setFound(r.found); })}>{busy === 'find' ? '찾는 중… (3초)' : '같은 네트워크에서 자동 찾기'}</Btn>
      </div>
      {found && (found.length ? <ul className="space-y-1">{found.map(f => <li key={f.ip}><button type="button" onClick={() => setIp(f.ip)} className="flex w-full justify-between rounded-md border border-line px-2 py-1.5 text-xs hover:border-cyan/60"><span>{f.name || 'Flashforge'}</span><span className="num text-mute">{f.ip} · {f.serialMasked}</span></button></li>)}</ul>
        : <p className="text-[11px] leading-snug text-mute">찾지 못했습니다. 프린터 화면의 네트워크 메뉴에서 IP 주소를 확인해 직접 입력해 주세요.</p>)}

      <label className="block text-[11px] text-mute">프린터 IP 주소<input className={field + ' mt-1 num'} value={ip} onChange={e => setIp(e.target.value)} placeholder="192.168.0.25" inputMode="decimal" autoComplete="off" /></label>
      <label className="block text-[11px] text-mute">시리얼 번호 (Serial Number)<input className={field + ' mt-1 num'} value={sn} onChange={e => setSn(e.target.value)} placeholder={conn.serialMasked || 'SNMOMC9A00000'} autoComplete="off" /></label>
      <label className="block text-[11px] text-mute">체크 코드 (Printer ID / Check Code)<input className={field + ' mt-1 num'} type="password" value={code} onChange={e => setCode(e.target.value)} placeholder="프린터 화면 › LAN 모드에 표시되는 코드" autoComplete="off" /></label>
      <p className="text-[10.5px] leading-snug text-dim">입력한 정보는 서버 PC 에만 저장되며 이 화면으로 다시 내려오지 않습니다.</p>
      {msg && <p className={`text-[11px] leading-snug ${msg.ok ? 'text-ok' : 'text-err'}`}>{msg.text}</p>}
      <div className="flex gap-1.5">
        <Btn className="flex-1" disabled={!!busy} onClick={() => run('test', async () => { const r = await api('/api/printer/test', body); setMsg(r.ok ? { ok: true, text: `응답 확인: ${r.name || '프린터'} · 펌웨어 ${r.firmware || '?'} · ${r.latencyMs}ms` } : { ok: false, text: r.error }); })}>{busy === 'test' ? '확인 중…' : '연결 테스트'}</Btn>
        <Btn tone="primary" className="flex-1" disabled={!!busy} onClick={() => run('conn', async () => { const r = await api('/api/printer/connect', body); if (!r.ok) setMsg({ ok: false, text: r.error }); else { setSn(''); setCode(''); } })}>저장 후 연결</Btn>
      </div>
      {connected && <div className="flex gap-1.5"><Btn className="flex-1" onClick={() => api('/api/printer/disconnect', {})}>연결 해제</Btn><Btn tone="danger" className="flex-1" onClick={() => api('/api/printer/disconnect', { forget: true })}>저장된 정보 삭제</Btn></div>}
      <label className="flex items-center gap-2 border-t border-line pt-3 text-xs">
        <span className="shrink-0">수집 주기</span>
        <input type="range" min={500} max={10000} step={500} value={poll} onChange={e => setPoll(+e.target.value)} onPointerUp={() => api('/api/printer/poll', { ms: poll })} onKeyUp={() => api('/api/printer/poll', { ms: poll })} className="min-w-0 flex-1" />
        <span className="num w-10 text-right">{(poll / 1000).toFixed(1)}초</span>
      </label>
    </div>
  );
}

function Camera() {
  const view = useApp(s => s.view); const setView = useApp(s => s.setView); const printerCam = useApp(s => s.conn.cameraUrl);
  const [url, setUrl] = useState(view.cameraUrl);
  return (
    <div className="space-y-2">
      {printerCam && <p className="text-[11px] text-mute">프린터가 알려 준 카메라 주소: <button type="button" className="num text-cyan underline" onClick={() => { setUrl(printerCam); setView({ cameraUrl: printerCam }); }}>{printerCam}</button></p>}
      <label className="block text-[11px] text-mute">카메라 주소 (MJPEG 스트림)<input className={field + ' mt-1'} value={url} onChange={e => setUrl(e.target.value)} placeholder="http://192.168.0.50:8080/?action=stream" /></label>
      <Btn tone="primary" onClick={() => setView({ cameraUrl: url.trim() })}>저장</Btn>
      <p className="text-[10.5px] leading-snug text-dim">프린터에 카메라가 없으면 외부 IP 카메라의 MJPEG 주소를 넣으면 됩니다. 화면 상단의 "분할 / 카메라" 버튼으로 3D 화면과 나란히 볼 수 있습니다. 주소는 이 브라우저에만 저장됩니다.</p>
    </div>
  );
}

const RESULT: Record<string, [string, string]> = { completed: ['성공', 'text-ok'], failed: ['실패', 'text-err'], cancelled: ['취소', 'text-warn'], running: ['진행 중', 'text-cyan'] };
function History() {
  const [d, setD] = useState<{ jobs: any[]; daily: any[]; monthly: any[] } | null>(null); const [err, setErr] = useState('');
  useEffect(() => { Promise.all([api('/api/history'), api('/api/history/stats')]).then(([a, b]) => setD({ jobs: a.jobs, ...b })).catch(e => setErr(e.message)); }, []);
  if (err) return <p className="text-xs text-mute">서버가 실행 중일 때 실제 출력 이력이 기록됩니다.</p>;
  if (!d) return <p className="text-xs text-mute">불러오는 중…</p>;
  if (!d.jobs.length) return <p className="text-xs text-mute">아직 기록된 출력이 없습니다. 프린터가 연결된 상태에서 출력하면 자동으로 기록됩니다.</p>;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 text-[11px]">
        {([['일별', d.daily], ['월별', d.monthly]] as const).map(([label, rows]) => (
          <div key={label} className="rounded-md border border-line p-2"><div className="mb-1 text-mute">{label}</div>
            {rows.slice(0, 5).map((r: any) => <div key={r.period} className="num flex justify-between"><span>{r.period}</span><span>{r.jobs}건 · {fmtDur(r.seconds)}</span></div>)}</div>
        ))}
      </div>
      <ul className="space-y-1">
        {d.jobs.map(j => (
          <li key={j.id} className="rounded-md border border-line px-2 py-1.5 text-xs">
            <div className="flex justify-between gap-2"><span className="truncate">{j.file}</span><span className={`shrink-0 ${RESULT[j.result]?.[1]}`}>{RESULT[j.result]?.[0] ?? j.result}</span></div>
            <div className="num mt-0.5 flex justify-between text-[10.5px] text-mute"><span>{new Date(j.started_at).toLocaleString('ko-KR')}</span><span>{fmtDur(j.duration_s)} · {(j.progress * 100).toFixed(0)}% · {j.layers}/{j.total_layers}층</span></div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Debug() {
  const [raw, setRaw] = useState('불러오는 중…');
  const load = () => api('/api/debug/raw').then(r => setRaw(JSON.stringify(r, null, 2))).catch(() => setRaw('서버에 연결할 수 없습니다.'));
  useEffect(() => { load(); const t = setInterval(load, 2000); return () => clearInterval(t); }, []);
  return (
    <div>
      <p className="mb-1.5 text-[10.5px] leading-snug text-dim">프린터가 보낸 원본 응답입니다. 시리얼·MAC·등록 코드는 가려서 표시합니다. (2초마다 갱신)</p>
      <pre className="num max-h-[46vh] overflow-auto rounded-md border border-line bg-bg p-2 text-[10.5px] leading-relaxed text-ink/85">{raw}</pre>
    </div>
  );
}

export function Settings({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('conn');
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-3" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="설정" className="flex max-h-full w-full max-w-md flex-col rounded-xl border border-line bg-panel" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 pt-3.5"><h2 className="text-sm font-semibold">설정</h2><Btn onClick={onClose}>닫기</Btn></div>
        <div className="mt-2.5 flex gap-1 border-b border-line px-3" role="tablist">
          {TABS.map(([v, l]) => <button key={v} role="tab" aria-selected={tab === v} type="button" onClick={() => setTab(v)} className={`-mb-px min-h-9 border-b-2 px-2 text-xs ${tab === v ? 'border-cyan text-cyan' : 'border-transparent text-mute hover:text-ink'}`}>{l}</button>)}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{tab === 'conn' ? <Connection /> : tab === 'camera' ? <Camera /> : tab === 'history' ? <History /> : <Debug />}</div>
      </div>
    </div>
  );
}
