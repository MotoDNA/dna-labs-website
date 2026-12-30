import { featureFromName, F } from './features';

export interface ParsedPrint {
  fileName: string;
  /** 모든 이동(이동+압출). i번째 이동은 pts[i] → pts[i+1] */
  moveCount: number;
  pts: Float32Array;        // 3*(moveCount+1)
  moveT: Float32Array;      // 이동 종료 시점의 누적 시간(초)
  moveExt: Uint32Array;     // moveCount+1, i번째 이동 이전의 압출 세그먼트 수
  moveTool: Uint8Array;
  moveSpeed: Float32Array;  // mm/s
  /** 압출 세그먼트 (GPU 인스턴스 속성으로 그대로 사용) */
  segCount: number;
  segA: Float32Array;       // 3*segCount 시작점
  segB: Float32Array;       // 3*segCount 끝점
  segInfo: Float32Array;    // 4*segCount [tool, feature, width, height]
  /** 레이어 */
  layerCount: number;
  layerMoveStart: Uint32Array;
  layerZ: Float32Array;
  toolChanges: { move: number; tool: number; layer: number }[];
  meta: {
    totalTime: number;          // 이동 속도 기반 추정(초)
    slicerTime: number;         // 슬라이서가 적어 둔 예상 시간(초), 없으면 0
    filamentMm: number[];       // 툴별 사용 길이
    featureMm: number[];        // 피처별 압출 경로 길이
    colors: string[];           // 슬라이서가 적어 둔 필라멘트 색
    materials: string[];
    bbox: [number, number, number, number, number, number]; // minX,minY,minZ,maxX,maxY,maxZ (압출 기준)
    layerHeight: number;
    retractions: number;
    slicer: string;
    lines: number;
    toolsUsed: number[];
    hasLayerComments: boolean;
  };
}

const FIL_AREA = Math.PI * (1.75 / 2) ** 2;

class GrowF32 {
  a: Float32Array; n = 0;
  constructor(cap: number) { this.a = new Float32Array(cap); }
  ensure(extra: number) {
    if (this.n + extra > this.a.length) {
      const b = new Float32Array(Math.max(this.a.length * 2, this.n + extra)); b.set(this.a); this.a = b;
    }
  }
  push3(x: number, y: number, z: number) { this.ensure(3); const a = this.a, n = this.n; a[n] = x; a[n + 1] = y; a[n + 2] = z; this.n = n + 3; }
  push4(x: number, y: number, z: number, w: number) { this.ensure(4); const a = this.a, n = this.n; a[n] = x; a[n + 1] = y; a[n + 2] = z; a[n + 3] = w; this.n = n + 4; }
  push(x: number) { this.ensure(1); this.a[this.n++] = x; }
  done() { return this.a.slice(0, this.n); }
}
class GrowU32 {
  a: Uint32Array; n = 0;
  constructor(cap: number) { this.a = new Uint32Array(cap); }
  push(x: number) { if (this.n >= this.a.length) { const b = new Uint32Array(this.a.length * 2); b.set(this.a); this.a = b; } this.a[this.n++] = x; }
  done() { return this.a.slice(0, this.n); }
}
class GrowU8 {
  a: Uint8Array; n = 0;
  constructor(cap: number) { this.a = new Uint8Array(cap); }
  push(x: number) { if (this.n >= this.a.length) { const b = new Uint8Array(this.a.length * 2); b.set(this.a); this.a = b; } this.a[this.n++] = x; }
  done() { return this.a.slice(0, this.n); }
}

function parseDuration(s: string): number {
  let t = 0;
  const re = /(\d+(?:\.\d+)?)\s*([dhms])/g; let m: RegExpExecArray | null;
  while ((m = re.exec(s))) t += parseFloat(m[1]) * ({ d: 86400, h: 3600, m: 60, s: 1 } as Record<string, number>)[m[2]];
  return t;
}

/**
 * 스트리밍 G-code 파서. feed() 로 텍스트 조각을 계속 넣고 finish() 로 결과를 받는다.
 * 파일 전체를 한 번에 메모리에 올리지 않아도 된다.
 */
export class GcodeParser {
  private rest = '';
  private x = 0; private y = 0; private z = 0; private e = 0; private f = 1500;
  private abs = true; private absE = true;
  private tool = 0; private feature = F.unknown;
  private width = 0; private height = 0;
  private pendingT = 0; private time = 0;
  private pts = new GrowF32(3 << 16); private moveT = new GrowF32(1 << 16);
  private moveExt = new GrowU32(1 << 16); private moveTool = new GrowU8(1 << 16); private moveSpeed = new GrowF32(1 << 16);
  private segA = new GrowF32(3 << 16); private segB = new GrowF32(3 << 16); private segInfo = new GrowF32(4 << 16);
  private layerStart = new GrowU32(1024); private layerZ = new GrowF32(1024);
  private moves = 0; private segs = 0;
  private hasLayerComments = false; private pendingLayer = false; private pendingLayerZ = NaN;
  private lastExtZ = -1e9;
  private toolChanges: ParsedPrint['toolChanges'] = [];
  private filamentMm: number[] = []; private featureMm: number[] = new Array(16).fill(0);
  private colors: string[] = []; private materials: string[] = [];
  private bbox: ParsedPrint['meta']['bbox'] = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  private retractions = 0; private slicer = ''; private slicerTime = 0; private lines = 0;
  private layerHeightHint = 0; private prevLayerZ = 0;

  constructor(private fileName = '') { this.pts.push3(0, 0, 0); this.moveExt.push(0); }

  feed(chunk: string) {
    const text = this.rest + chunk;
    let start = 0;
    for (;;) {
      const nl = text.indexOf('\n', start);
      if (nl < 0) break;
      this.line(text, start, nl);
      start = nl + 1;
    }
    this.rest = text.slice(start);
  }

  private newLayer(z: number) {
    this.layerStart.push(this.moves);
    this.layerZ.push(z);
  }

  private comment(c: string) {
    // c 는 ';' 뒤의 내용
    if (c.startsWith('TYPE:')) { this.feature = featureFromName(c.slice(5)); return; }
    if (c.startsWith('LAYER_CHANGE') || c.startsWith(' CHANGE_LAYER') || c.startsWith('LAYER:')) {
      this.hasLayerComments = true; this.pendingLayer = true; this.pendingLayerZ = NaN; return;
    }
    if (c.startsWith('Z:')) { const v = parseFloat(c.slice(2)); if (this.pendingLayer && isFinite(v)) this.pendingLayerZ = v; return; }
    if (c.startsWith('HEIGHT:')) { const v = parseFloat(c.slice(7)); if (v > 0) this.height = v; return; }
    if (c.startsWith('WIDTH:')) { const v = parseFloat(c.slice(6)); if (v > 0) this.width = v; return; }
    const t = c.trim();
    if (t.startsWith('Z_HEIGHT:')) { const v = parseFloat(t.slice(9)); if (this.pendingLayer && isFinite(v)) this.pendingLayerZ = v; return; }
    if (t.startsWith('LAYER_HEIGHT:')) { const v = parseFloat(t.slice(13)); if (v > 0) this.height = v; return; }
    const eq = t.indexOf('=');
    if (eq > 0 && eq < 48) {
      const k = t.slice(0, eq).trim(), v = t.slice(eq + 1).trim();
      if (k === 'filament_colour' || k === 'extruder_colour' && !this.colors.length) this.colors = v.split(';').map(s => s.trim()).filter(s => /^#[0-9a-fA-F]{6}/.test(s)).map(s => s.slice(0, 7).toUpperCase());
      else if (k === 'filament_type') this.materials = v.split(';').map(s => s.trim());
      else if (k === 'layer_height') this.layerHeightHint = parseFloat(v) || 0;
      else if (k.startsWith('estimated printing time') || k === 'total estimated time' || k === 'model printing time') { const d = parseDuration(v); if (d > this.slicerTime) this.slicerTime = d; }
      return;
    }
    if (!this.slicer) {
      const m = /(OrcaSlicer|Orca-Flashforge|BambuStudio|PrusaSlicer|SuperSlicer|Cura_SteamEngine|FlashPrint|PRINT DNA sample)[^\n]*/i.exec(t);
      if (m) this.slicer = m[0].slice(0, 60);
    }
    if (t.startsWith('TIME:')) { const v = parseFloat(t.slice(5)); if (v > 0) this.slicerTime = v; }
  }

  private line(s: string, a: number, b: number) {
    this.lines++;
    // 앞 공백 건너뛰기
    while (a < b && (s.charCodeAt(a) === 32 || s.charCodeAt(a) === 9)) a++;
    if (a >= b) return;
    let c0 = s.charCodeAt(a);
    if (c0 === 59) { this.comment(s.slice(a + 1, s.charCodeAt(b - 1) === 13 ? b - 1 : b)); return; }
    const sc = s.indexOf(';', a);
    if (sc >= 0 && sc < b) b = sc;
    if (c0 >= 97) c0 -= 32;
    // 명령 번호
    let i = a + 1, num = 0, hasNum = false;
    while (i < b) { const d = s.charCodeAt(i) - 48; if (d < 0 || d > 9) break; num = num * 10 + d; hasNum = true; i++; }
    if (!hasNum) return;
    if (c0 === 71) { // G
      if (num === 0 || num === 1 || num === 2 || num === 3) this.motion(s, i, b, num);
      else if (num === 90) this.abs = true;
      else if (num === 91) this.abs = false;
      else if (num === 92) this.g92(s, i, b);
      else if (num === 4) { const p = this.param(s, i, b, 80), q = this.param(s, i, b, 83); this.pendingT += isNaN(q) ? (isNaN(p) ? 0 : p / 1000) : q; }
      else if (num === 28) { /* 홈: 위치는 다음 절대 이동에서 정해진다 */ }
    } else if (c0 === 77) { // M
      if (num === 82) this.absE = true;
      else if (num === 83) this.absE = false;
      else if (num === 600) this.toolChanges.push({ move: this.moves, tool: -1, layer: this.layerStart.n });
    } else if (c0 === 84) { // T
      if (num <= 15 && num !== this.tool) {
        this.tool = num;
        this.toolChanges.push({ move: this.moves, tool: num, layer: this.layerStart.n });
      }
    }
  }

  private param(s: string, i: number, b: number, letter: number): number {
    for (let k = i; k < b; k++) {
      let c = s.charCodeAt(k); if (c >= 97) c -= 32;
      if (c === letter) return parseFloat(s.slice(k + 1, b));
    }
    return NaN;
  }

  private g92(s: string, i: number, b: number) {
    const x = this.param(s, i, b, 88), y = this.param(s, i, b, 89), z = this.param(s, i, b, 90), e = this.param(s, i, b, 69);
    if (!isNaN(e)) this.e = e;
    // XYZ 재설정은 드물다. 좌표계를 깨지 않도록 E 만 반영하고 XYZ 는 값이 있을 때만 적용.
    if (!isNaN(x)) this.x = x; if (!isNaN(y)) this.y = y; if (!isNaN(z)) this.z = z;
    if (!isNaN(x) || !isNaN(y) || !isNaN(z)) this.teleport();
  }

  /** 좌표가 이동 없이 바뀐 경우 경로가 끊기도록 현재점을 갱신 */
  private teleport() {
    const n = this.pts.n; this.pts.a[n - 3] = this.x; this.pts.a[n - 2] = this.y; this.pts.a[n - 1] = this.z;
  }

  private motion(s: string, i: number, b: number, g: number) {
    let nx = NaN, ny = NaN, nz = NaN, ne = NaN, nf = NaN, ci = NaN, cj = NaN;
    // 파라미터 스캔
    let k = i;
    while (k < b) {
      let c = s.charCodeAt(k);
      if (c >= 97) c -= 32;
      if (c >= 65 && c <= 90) {
        let j = k + 1;
        while (j < b) { const d = s.charCodeAt(j); if ((d >= 48 && d <= 57) || d === 46 || d === 45 || d === 43) j++; else break; }
        if (j > k + 1) {
          const v = +s.slice(k + 1, j);
          if (c === 88) nx = v; else if (c === 89) ny = v; else if (c === 90) nz = v; else if (c === 69) ne = v;
          else if (c === 70) nf = v; else if (c === 73) ci = v; else if (c === 74) cj = v;
        }
        k = j;
      } else k++;
    }
    if (!isNaN(nf) && nf > 0) this.f = nf;
    const ox = this.x, oy = this.y, oz = this.z;
    let tx = ox, ty = oy, tz = oz;
    if (this.abs) { if (!isNaN(nx)) tx = nx; if (!isNaN(ny)) ty = ny; if (!isNaN(nz)) tz = nz; }
    else { if (!isNaN(nx)) tx += nx; if (!isNaN(ny)) ty += ny; if (!isNaN(nz)) tz += nz; }
    let de = 0;
    if (!isNaN(ne)) { if (this.absE) { de = ne - this.e; this.e = ne; } else { de = ne; this.e += ne; } }

    if ((g === 2 || g === 3) && (!isNaN(ci) || !isNaN(cj))) {
      const cx = ox + (ci || 0), cy = oy + (cj || 0);
      const r = Math.hypot(ox - cx, oy - cy);
      let a0 = Math.atan2(oy - cy, ox - cx), a1 = Math.atan2(ty - cy, tx - cx);
      let sweep = a1 - a0;
      if (g === 2) { if (sweep >= -1e-9) sweep -= Math.PI * 2; } else { if (sweep <= 1e-9) sweep += Math.PI * 2; }
      const arcLen = Math.abs(sweep) * r;
      const n = Math.max(2, Math.min(180, Math.ceil(Math.max(Math.abs(sweep) / (Math.PI / 18), arcLen / 1.5))));
      for (let q = 1; q <= n; q++) {
        const t = q / n, an = a0 + sweep * t;
        const px = q === n ? tx : cx + r * Math.cos(an), py = q === n ? ty : cy + r * Math.sin(an);
        this.addMove(px, py, oz + (tz - oz) * t, de / n);
      }
      return;
    }
    this.addMove(tx, ty, tz, de);
  }

  private addMove(tx: number, ty: number, tz: number, de: number) {
    const dx = tx - this.x, dy = ty - this.y, dz = tz - this.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const v = Math.max(this.f, 1) / 60;
    if (dist < 1e-5) {
      if (de !== 0) { this.pendingT += Math.abs(de) / v; if (de < 0) this.retractions++; }
      return;
    }
    const ext = de > 1e-6 && (dx * dx + dy * dy) > 1e-8;
    if (ext) {
      // 레이어 시작 판정
      if (this.hasLayerComments) {
        if (this.pendingLayer) { this.newLayer(isNaN(this.pendingLayerZ) ? tz : this.pendingLayerZ); this.pendingLayer = false; this.prevLayerZ = this.lastExtZ > -1e8 ? this.lastExtZ : 0; }
      } else if (tz > this.lastExtZ + 1e-4) {
        this.prevLayerZ = this.lastExtZ > -1e8 ? this.lastExtZ : 0;
        this.newLayer(tz);
      }
      this.lastExtZ = Math.max(this.lastExtZ, tz);
      let h = this.height || this.layerHeightHint || (tz - this.prevLayerZ) || 0.2;
      if (!(h > 0.02 && h < 1.5)) h = 0.2;
      let w = this.width;
      if (!w) { w = (de * FIL_AREA) / (dist * h); if (!(w > 0.15)) w = 0.15; if (w > 1.5) w = 1.5; }
      this.segA.push3(this.x, this.y, this.z); this.segB.push3(tx, ty, tz);
      this.segInfo.push4(this.tool, this.feature, w, h);
      this.segs++;
      this.filamentMm[this.tool] = (this.filamentMm[this.tool] || 0) + de;
      this.featureMm[this.feature] += dist;
      const bb = this.bbox;
      if (this.layerStart.n > 0 && this.feature !== F.skirt) {
        const lx = Math.min(this.x, tx), hx = Math.max(this.x, tx), ly = Math.min(this.y, ty), hy = Math.max(this.y, ty);
        if (lx < bb[0]) bb[0] = lx; if (ly < bb[1]) bb[1] = ly; if (hx > bb[3]) bb[3] = hx; if (hy > bb[4]) bb[4] = hy;
        if (tz > bb[5]) bb[5] = tz; if (tz < bb[2]) bb[2] = tz;
      }
    }
    this.time += this.pendingT + dist / v; this.pendingT = 0;
    this.pts.push3(tx, ty, tz); this.moveT.push(this.time); this.moveTool.push(this.tool); this.moveSpeed.push(v);
    this.moves++;
    this.moveExt.push(this.segs);
    this.x = tx; this.y = ty; this.z = tz;
  }

  finish(): ParsedPrint {
    if (this.rest) { this.line(this.rest + '\n', 0, this.rest.length); this.rest = ''; }
    const layerZ = this.layerZ.done();
    let lh = this.layerHeightHint;
    if (!lh && layerZ.length > 2) lh = +(layerZ[2] - layerZ[1]).toFixed(3);
    const bb = this.bbox; if (bb[0] > bb[3]) { bb[0] = bb[1] = bb[2] = 0; bb[3] = bb[4] = bb[5] = 0; }
    const toolsUsed: number[] = []; this.filamentMm.forEach((v, i) => { if (v > 0) toolsUsed.push(i); });
    return {
      fileName: this.fileName, moveCount: this.moves, pts: this.pts.done(), moveT: this.moveT.done(), moveExt: this.moveExt.done(),
      moveTool: this.moveTool.done(), moveSpeed: this.moveSpeed.done(),
      segCount: this.segs, segA: this.segA.done(), segB: this.segB.done(), segInfo: this.segInfo.done(),
      layerCount: layerZ.length, layerMoveStart: this.layerStart.done(), layerZ, toolChanges: this.toolChanges,
      meta: {
        totalTime: this.time, slicerTime: this.slicerTime, filamentMm: Array.from(this.filamentMm, v => v || 0), featureMm: this.featureMm,
        colors: this.colors, materials: this.materials, bbox: bb, layerHeight: lh || 0.2, retractions: this.retractions,
        slicer: this.slicer, lines: this.lines, toolsUsed, hasLayerComments: this.hasLayerComments,
      },
    };
  }
}

export function parseGcodeText(text: string, fileName = ''): ParsedPrint {
  const p = new GcodeParser(fileName); p.feed(text); return p.finish();
}

export const transferables = (p: ParsedPrint): ArrayBuffer[] =>
  [p.pts, p.moveT, p.moveExt, p.moveTool, p.moveSpeed, p.segA, p.segB, p.segInfo, p.layerMoveStart, p.layerZ].map(a => a.buffer as ArrayBuffer);
