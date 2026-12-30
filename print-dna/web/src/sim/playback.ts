import type { ParsedPrint } from '../gcode/parser';

/** 3D 화면이 매 프레임 읽는 값. React 상태가 아니라 가변 객체라서 60fps 로 바뀌어도 화면 전체가 다시 그려지지 않는다. */
export const twin = {
  head: [0, 0, 0] as [number, number, number],
  printed: 0,          // 지금까지 압출된 세그먼트 수(소수 = 마지막 세그먼트 진행 정도)
  layer: 0,
  tool: 0,
  extruding: false,
  moving: false,
};

export interface Pose { move: number; x: number; y: number; z: number; printed: number; layer: number; tool: number; speed: number; extruding: boolean; }

function upperBound(a: ArrayLike<number>, n: number, v: number) { // 첫 a[i] > v
  let lo = 0, hi = n;
  while (lo < hi) { const m = (lo + hi) >>> 1; if (a[m] > v) hi = m; else lo = m + 1; }
  return lo;
}

export function layerOfMove(p: ParsedPrint, move: number) { return upperBound(p.layerMoveStart, p.layerCount, move); }

export function poseAt(p: ParsedPrint, t: number, out: Pose): Pose {
  const n = p.moveCount;
  if (n === 0) return out;
  let i = upperBound(p.moveT, n, t);
  if (i >= n) { i = n - 1; t = p.moveT[i]; }
  const t0 = i > 0 ? p.moveT[i - 1] : 0, t1 = p.moveT[i];
  // 이동 사이의 정지 시간(리트랙션, 대기)은 이동 앞쪽에 포함되어 있다 → 이동 구간은 뒤쪽에 둔다.
  const a = i * 3, b = a + 3, pts = p.pts;
  const dx = pts[b] - pts[a], dy = pts[b + 1] - pts[a + 1], dz = pts[b + 2] - pts[a + 2];
  const dur = Math.sqrt(dx * dx + dy * dy + dz * dz) / (p.moveSpeed[i] || 1);
  const ms = Math.max(t0, t1 - dur);
  const f = t <= ms ? 0 : t1 > ms ? Math.min(1, (t - ms) / (t1 - ms)) : 1;
  out.move = i;
  out.x = pts[a] + dx * f; out.y = pts[a + 1] + dy * f; out.z = pts[a + 2] + dz * f;
  const ext = p.moveExt[i + 1] > p.moveExt[i];
  out.printed = p.moveExt[i] + (ext ? f : 0);
  out.extruding = ext && f > 0 && f < 1;
  out.layer = layerOfMove(p, i);
  out.tool = p.moveTool[i];
  out.speed = f > 0 && f < 1 ? p.moveSpeed[i] : 0;
  return out;
}

export const layerStartTime = (p: ParsedPrint, layer: number) => { // layer: 1-based
  const m = p.layerMoveStart[Math.min(Math.max(layer, 1), p.layerCount) - 1];
  return m > 0 ? p.moveT[m - 1] : 0;
};
export const layerEndTime = (p: ParsedPrint, layer: number) =>
  layer >= p.layerCount ? p.meta.totalTime : layerStartTime(p, layer + 1);
/** 해당 레이어까지(포함) 압출된 세그먼트 수 */
export const segsThroughLayer = (p: ParsedPrint, layer: number) =>
  layer >= p.layerCount ? p.segCount : layer < 1 ? p.moveExt[p.layerMoveStart[0] ?? 0] : p.moveExt[p.layerMoveStart[layer]];
