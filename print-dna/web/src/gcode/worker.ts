/// <reference lib="webworker" />
import { unzipSync, strFromU8 } from 'fflate';
import { GcodeParser, transferables } from './parser';

export type WorkerIn = { file: File } | { url: string; name: string };
export type WorkerOut =
  | { type: 'progress'; pct: number }
  | { type: 'done'; print: import('./parser').ParsedPrint }
  | { type: 'error'; message: string };

const post = (m: WorkerOut, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);

async function parseStream(stream: ReadableStream<Uint8Array>, total: number, name: string) {
  const parser = new GcodeParser(name);
  const dec = new TextDecoder();
  const reader = stream.getReader();
  let read = 0, last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    read += value.byteLength;
    parser.feed(dec.decode(value, { stream: true }));
    const pct = total ? read / total : 0;
    if (pct - last > 0.02) { last = pct; post({ type: 'progress', pct }); }
  }
  parser.feed(dec.decode());
  return parser.finish();
}

self.onmessage = async (ev: MessageEvent<WorkerIn>) => {
  try {
    let blob: Blob, name: string;
    if ('file' in ev.data) { blob = ev.data.file; name = ev.data.file.name; }
    else { const r = await fetch(ev.data.url); if (!r.ok) throw new Error(`파일을 불러오지 못했습니다 (${r.status})`); blob = await r.blob(); name = ev.data.name; }
    let print;
    if (/\.3mf$/i.test(name)) {
      // 3MF 는 ZIP. 슬라이싱된 3MF(.gcode.3mf)는 Metadata/plate_N.gcode 를 포함한다.
      const files = unzipSync(new Uint8Array(await blob.arrayBuffer()), { filter: f => /\.gcode$/i.test(f.name) });
      const keys = Object.keys(files).sort();
      if (!keys.length) throw new Error('이 3MF 에는 슬라이싱된 G-code 가 없습니다. 슬라이서에서 "플레이트 슬라이스 후 내보내기"한 파일을 올려 주세요.');
      const parser = new GcodeParser(name);
      const data = files[keys[0]]; const step = 4 << 20;
      for (let o = 0; o < data.length; o += step) { parser.feed(strFromU8(data.subarray(o, Math.min(o + step, data.length)))); post({ type: 'progress', pct: o / data.length }); }
      print = parser.finish();
    } else {
      print = await parseStream(blob.stream() as ReadableStream<Uint8Array>, blob.size, name);
    }
    if (!print.segCount) throw new Error('압출 경로를 찾지 못했습니다. G-code 파일이 맞는지 확인해 주세요.');
    post({ type: 'done', print }, transferables(print));
  } catch (e) {
    post({ type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
