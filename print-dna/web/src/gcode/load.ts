import type { ParsedPrint } from './parser';
import type { WorkerIn, WorkerOut } from './worker';

/** Web Worker 에서 G-code 를 분석한다. 화면(메인 스레드)은 멈추지 않는다. */
export function loadPrint(input: WorkerIn, onProgress?: (pct: number) => void): Promise<ParsedPrint> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent<WorkerOut>) => {
      const m = ev.data;
      if (m.type === 'progress') onProgress?.(m.pct);
      else if (m.type === 'done') { w.terminate(); resolve(m.print); }
      else { w.terminate(); reject(new Error(m.message)); }
    };
    w.onerror = e => { w.terminate(); reject(new Error(e.message || '분석 중 오류')); };
    w.postMessage(input);
  });
}
