/**
 * SQLite 저장소. Node 내장 모듈(node:sqlite)을 사용하므로 별도 컴파일이 필요 없다.
 * 프린터 인증 정보는 이 파일(서버 PC)에만 저장되고 브라우저로는 절대 전달되지 않는다.
 */
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';

export interface Job { id: number; file: string; started_at: number; ended_at: number | null; duration_s: number; result: string; progress: number; layers: number; total_layers: number; filament_json: string; printer: string; }

export function openDb(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  try { chmodSync(path, 0o600); } catch { /* Windows 등 */ }
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS config (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, file TEXT NOT NULL, started_at INTEGER NOT NULL, ended_at INTEGER,
      duration_s INTEGER NOT NULL DEFAULT 0, result TEXT NOT NULL DEFAULT 'running', progress REAL NOT NULL DEFAULT 0,
      layers INTEGER NOT NULL DEFAULT 0, total_layers INTEGER NOT NULL DEFAULT 0, filament_json TEXT NOT NULL DEFAULT '[]', printer TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS job_samples (job_id INTEGER NOT NULL, t INTEGER NOT NULL, progress REAL, layer INTEGER, nozzle REAL, bed REAL);
    CREATE INDEX IF NOT EXISTS job_samples_job ON job_samples(job_id, t);
  `);
  const getCfg = db.prepare('SELECT value FROM config WHERE key = ?');
  const setCfg = db.prepare('INSERT INTO config(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  return {
    get<T>(key: string): T | null { const r = getCfg.get(key) as { value: string } | undefined; return r ? JSON.parse(r.value) : null; },
    set(key: string, value: unknown) { setCfg.run(key, JSON.stringify(value)); },
    del(key: string) { db.prepare('DELETE FROM config WHERE key = ?').run(key); },
    startJob(file: string, printer: string, totalLayers: number, filament: unknown) {
      return Number(db.prepare('INSERT INTO jobs(file, started_at, printer, total_layers, filament_json) VALUES(?,?,?,?,?)').run(file, Date.now(), printer, totalLayers, JSON.stringify(filament)).lastInsertRowid);
    },
    updateJob(id: number, p: { progress: number; layers: number; duration_s: number; result?: string }) {
      db.prepare('UPDATE jobs SET progress = ?, layers = ?, duration_s = ?, result = COALESCE(?, result), ended_at = CASE WHEN ? IS NULL THEN ended_at ELSE ? END WHERE id = ?')
        .run(p.progress, p.layers, p.duration_s, p.result ?? null, p.result ?? null, Date.now(), id);
    },
    sample(id: number, s: { progress: number; layer: number; nozzle: number; bed: number }) {
      db.prepare('INSERT INTO job_samples VALUES(?,?,?,?,?,?)').run(id, Date.now(), s.progress, s.layer, s.nozzle, s.bed);
    },
    runningJob(): Job | null { return (db.prepare("SELECT * FROM jobs WHERE result = 'running' ORDER BY id DESC LIMIT 1").get() as Job | undefined) ?? null; },
    jobs(limit = 100): Job[] { return db.prepare('SELECT * FROM jobs ORDER BY id DESC LIMIT ?').all(limit) as unknown as Job[]; },
    samples(id: number) { return db.prepare('SELECT t, progress, layer, nozzle, bed FROM job_samples WHERE job_id = ? ORDER BY t').all(id); },
    stats(unit: 'day' | 'month') {
      const fmt = unit === 'day' ? '%Y-%m-%d' : '%Y-%m';
      return db.prepare(`SELECT strftime('${fmt}', started_at / 1000, 'unixepoch', 'localtime') AS period, COUNT(*) AS jobs,
        SUM(result = 'completed') AS completed, SUM(result IN ('failed','cancelled')) AS failed, SUM(duration_s) AS seconds
        FROM jobs WHERE result != 'running' GROUP BY period ORDER BY period DESC LIMIT 60`).all();
    },
  };
}
export type Db = ReturnType<typeof openDb>;
