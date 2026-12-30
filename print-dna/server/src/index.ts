/**
 * PRINT DNA 서버.
 * - 프린터를 주기적으로 조회(읽기 전용)하고 WebSocket 으로 브라우저에 전달한다.
 * - 인증 정보(시리얼, 체크 코드)는 서버 DB 에만 저장한다.
 * - 기본값은 이 PC(127.0.0.1)에서만 접속 가능. 다른 기기에서 보려면 HOST=0.0.0.0 으로 실행.
 */
import Fastify from 'fastify';
import websocket from '@fastify/websocket';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { FlashforgeClient, FlashforgeError, maskSecrets, maskSerial, normalizeDetail, type Creds } from './flashforge.ts';
import { discoverFlashforge } from './discovery.ts';
import { openDb } from './db.ts';
import type { ConnInfo, ServerState, Slot, Telemetry } from '../../web/src/core/types.ts';

const here = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 8787), HOST = process.env.HOST ?? '127.0.0.1';
const db = openDb(process.env.PRINTDNA_DB ?? join(here, '../data/printdna.sqlite'));
const app = Fastify({ logger: { level: 'warn' } });
await app.register(websocket);

// ── 연결 상태 ─────────────────────────────────────────────────────────
let creds: Creds | null = db.get<Creds>('printer');
let client: FlashforgeClient | null = null;
let pollMs = db.get<number>('pollMs') ?? 1000;
let timer: NodeJS.Timeout | null = null;
let telemetry: Telemetry | null = null, slots: Slot[] | null = null;
let lastRaw: unknown = null, lastProduct: unknown = null;
const conn: ConnInfo = { state: 'disconnected', protocol: 'flashforge-http', ip: creds?.ip ?? '', serialMasked: creds ? maskSerial(creds.serialNumber) : '', name: '', firmware: '', latencyMs: 0, lastError: '', lastOkAt: 0, pollMs, failures: 0, cameraUrl: '' };
const sockets = new Set<{ send(data: string): void }>();
const snapshot = (): ServerState => ({ type: 'state', conn, telemetry, slots });
const broadcast = () => { const m = JSON.stringify(snapshot()); for (const s of sockets) { try { s.send(m); } catch { /* 끊긴 소켓 */ } } };

// ── 출력 이력 ─────────────────────────────────────────────────────────
let jobId: number | null = db.runningJob()?.id ?? null, lastSample = 0, lastProgress = 0;
function track(t: Telemetry) {
  const active = t.status === 'printing' || t.status === 'paused' || (t.status === 'heating' && !!t.fileName);
  if (jobId == null && active && t.fileName) {
    jobId = db.startJob(t.fileName, conn.name, t.totalLayers, slots ?? []); lastProgress = 0;
  } else if (jobId != null) {
    const base = { progress: t.progress, layers: t.layer, duration_s: Math.round(t.elapsed) };
    if (t.status === 'completed') { db.updateJob(jobId, { ...base, progress: 1, result: 'completed' }); jobId = null; }
    else if (t.status === 'error') { db.updateJob(jobId, { ...base, result: 'failed' }); jobId = null; }
    else if (t.status === 'idle') { db.updateJob(jobId, { progress: lastProgress, layers: t.layer, duration_s: Math.round(t.elapsed), result: lastProgress >= 0.995 ? 'completed' : 'cancelled' }); jobId = null; }
    else if (Date.now() - lastSample > 30_000) { lastSample = Date.now(); lastProgress = t.progress; db.updateJob(jobId, base); db.sample(jobId, { progress: t.progress, layer: t.layer, nozzle: t.nozzleTemp, bed: t.bedTemp }); }
  }
}

// ── 폴링 (실패 시 간격을 늘려 자동 재연결) ───────────────────────────
async function poll() {
  if (!client) return;
  try {
    const { json, ms } = await client.detail();
    const n = normalizeDetail(json.detail);
    lastRaw = json; telemetry = n.telemetry; slots = n.slots;
    Object.assign(conn, { state: 'connected', latencyMs: Math.round(ms), lastError: '', lastOkAt: Date.now(), failures: 0, firmware: n.firmware, name: n.name, cameraUrl: n.cameraUrl });
    track(n.telemetry);
  } catch (e) {
    const err = e as FlashforgeError;
    conn.failures++; conn.lastError = err.message;
    conn.state = err.kind === 'auth' || err.kind === 'lan_mode' ? 'auth_error' : 'reconnecting';
    if (telemetry && conn.failures >= 3) telemetry = { ...telemetry, status: 'offline', quality: 'NONE', posQuality: 'NONE' };
  }
  broadcast();
  schedule();
}
function schedule() {
  if (timer) clearTimeout(timer);
  if (!client) return;
  const backoff = conn.failures === 0 ? pollMs : Math.min(10_000, pollMs * 2 ** Math.min(conn.failures, 4));
  timer = setTimeout(poll, backoff);
}
function connect(c: Creds) {
  creds = c; client = new FlashforgeClient(c);
  Object.assign(conn, { state: 'connecting', ip: c.ip, serialMasked: maskSerial(c.serialNumber), failures: 0, lastError: '' });
  telemetry = null; slots = null; broadcast();
  client.product().then(r => { lastProduct = r.json; }).catch(() => {});
  void poll();
}
function disconnect() {
  if (timer) clearTimeout(timer); timer = null; client = null; telemetry = null; slots = null; lastRaw = null;
  Object.assign(conn, { state: 'disconnected', failures: 0, lastError: '', latencyMs: 0 }); broadcast();
}

const validIp = (s: unknown): s is string => typeof s === 'string' && /^(\d{1,3}\.){3}\d{1,3}$/.test(s) && s.split('.').every(o => +o <= 255);
function parseCreds(b: any): Creds | string {
  if (!validIp(b?.ip)) return 'IP 주소 형식이 올바르지 않습니다. 예: 192.168.0.25';
  const serialNumber = String(b?.serialNumber ?? '').trim(), checkCode = String(b?.checkCode ?? '').trim();
  if (!serialNumber || !checkCode) return '시리얼 번호와 체크 코드를 입력해 주세요.';
  return { ip: b.ip, serialNumber, checkCode };
}

// ── API ───────────────────────────────────────────────────────────────
app.get('/ws', { websocket: true }, socket => {
  sockets.add(socket); socket.send(JSON.stringify(snapshot()));
  socket.on('close', () => sockets.delete(socket));
});
app.get('/api/state', () => snapshot());
app.post('/api/discover', async () => ({ found: (await discoverFlashforge()).map(f => ({ ...f, serialNumber: undefined, serialMasked: maskSerial(f.serialNumber), hasSerial: !!f.serialNumber })) }));
/** 저장하지 않고 연결만 시험 */
app.post('/api/printer/test', async (req, reply) => {
  const c = parseCreds(req.body); if (typeof c === 'string') return reply.code(400).send({ ok: false, error: c });
  try { const { json, ms } = await new FlashforgeClient(c).detail(); const n = normalizeDetail(json.detail); return { ok: true, latencyMs: Math.round(ms), name: n.name, firmware: n.firmware, status: n.telemetry.rawStatus }; }
  catch (e) { return { ok: false, error: (e as Error).message, kind: (e as FlashforgeError).kind }; }
});
app.post('/api/printer/connect', async (req, reply) => {
  const c = parseCreds(req.body); if (typeof c === 'string') return reply.code(400).send({ ok: false, error: c });
  db.set('printer', c); connect(c); return { ok: true };
});
app.post('/api/printer/disconnect', async (req) => { if ((req.body as any)?.forget) { db.del('printer'); creds = null; Object.assign(conn, { ip: '', serialMasked: '' }); } disconnect(); return { ok: true }; });
app.post('/api/printer/poll', async (req, reply) => {
  const ms = Number((req.body as any)?.ms); if (!(ms >= 500 && ms <= 30_000)) return reply.code(400).send({ ok: false, error: '수집 주기는 0.5~30초 사이여야 합니다.' });
  pollMs = Math.round(ms); conn.pollMs = pollMs; db.set('pollMs', pollMs); schedule(); broadcast(); return { ok: true };
});
/** 개발자 디버그: 원본 응답 (인증·식별 정보는 가림) */
app.get('/api/debug/raw', () => ({ at: conn.lastOkAt, detail: maskSecrets(lastRaw), product: maskSecrets(lastProduct) }));
app.get('/api/files', async (_req, reply) => { if (!client) return reply.code(409).send({ error: '프린터가 연결되어 있지 않습니다.' }); try { const { json } = await client.gcodeList(); return { files: json.gcodeListDetail ?? (json.gcodeList ?? []).map((n: string) => ({ gcodeFileName: n })) }; } catch (e) { return reply.code(502).send({ error: (e as Error).message }); } });
app.get('/api/thumb', async (req, reply) => {
  const name = String((req.query as any)?.name ?? ''); if (!client || !name) return reply.code(400).send({ error: '파일 이름이 필요합니다.' });
  try { const { json } = await client.gcodeThumb(name); return reply.type('image/png').send(Buffer.from(String(json.imageData ?? ''), 'base64')); } catch (e) { return reply.code(502).send({ error: (e as Error).message }); }
});
app.get('/api/history', () => ({ jobs: db.jobs() }));
app.get('/api/history/:id/samples', req => ({ samples: db.samples(Number((req.params as any).id)) }));
app.get('/api/history/stats', () => ({ daily: db.stats('day'), monthly: db.stats('month') }));

const dist = join(here, '../../web/dist');
if (existsSync(dist)) {
  await app.register(fastifyStatic, { root: dist });
  app.setNotFoundHandler((req, reply) => (req.url.startsWith('/api') ? reply.code(404).send({ error: 'not found' }) : reply.sendFile('index.html')));
}

await app.listen({ port: PORT, host: HOST });
console.log(`PRINT DNA 서버 실행 중 → http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
if (creds) { console.log(`저장된 프린터(${creds.ip})에 다시 연결합니다.`); connect(creds); }
