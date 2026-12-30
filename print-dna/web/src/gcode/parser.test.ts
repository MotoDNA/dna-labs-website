import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseGcodeText, GcodeParser } from './parser';
import { F } from './features';

describe('gcode parser', () => {
  it('절대/상대 좌표, 압출 모드, G92', () => {
    const p = parseGcodeText(`G90\nM82\nG92 E0\nG1 Z0.2 F600\nG1 X10 Y0 E1 F1200\nG1 X10 Y10 E2\nG1 E1.2 F2400\nG0 X0 Y0\nG91\nM83\nG1 X5 E0.5\n`);
    expect(p.segCount).toBe(3);
    expect(p.meta.retractions).toBe(1);
    expect(p.moveCount).toBe(5);
    expect(Array.from(p.segB.slice(6, 9))).toEqual([5, 0, expect.closeTo(0.2, 5)]);
    expect(p.meta.filamentMm[0]).toBeCloseTo(2.5, 5);
  });
  it('G2/G3 원호를 선분으로 분할', () => {
    const p = parseGcodeText(`G1 Z0.2\nG1 X10 Y0 F600\nG3 X-10 Y0 I-10 J0 E3\n`);
    expect(p.segCount).toBeGreaterThan(10);
    const last = p.segB.slice(-3);
    expect(last[0]).toBeCloseTo(-10, 4); expect(last[1]).toBeCloseTo(0, 4);
    const mid = Math.floor(p.segCount / 2) * 3;
    expect(p.segB[mid + 1]).toBeGreaterThan(8); // 반시계: 위쪽 반원
  });
  it('주석이 없으면 Z 변화로 레이어를 찾는다', () => {
    const p = parseGcodeText(`M83\nG1 Z0.2\nG1 X5 E1\nG1 Z0.4\nG1 X0 E1\nG1 Z0.8\nG0 X9\nG1 Z0.6\nG1 X5 E1\n`);
    expect(p.layerCount).toBe(3);
  });
  it('툴 교체와 피처 타입, 조각 입력(스트리밍)', () => {
    const src = `M83\n;LAYER_CHANGE\n;Z:0.2\nG1 Z0.2\n;TYPE:Outer wall\nG1 X5 E1\nT2\n;TYPE:Sparse infill\nG1 X9 E1\n`;
    const g = new GcodeParser(); for (let i = 0; i < src.length; i += 7) g.feed(src.slice(i, i + 7));
    const p = g.finish();
    expect(Array.from(p.segInfo.filter((_, i) => i % 4 < 2))).toEqual([0, F.outer, 2, F.infill]);
    expect(p.toolChanges).toEqual([{ move: 2, tool: 2, layer: 1 }]);
  });
  it('샘플 파일', () => {
    const p = parseGcodeText(readFileSync(new URL('../../public/samples/dna-helix-tower.gcode', import.meta.url), 'utf8'));
    expect(p.layerCount).toBe(240);
    expect(p.meta.toolsUsed).toEqual([0, 1, 2, 3]);
    expect(p.meta.colors).toHaveLength(4);
    expect(p.meta.bbox[5]).toBeCloseTo(48, 3);
    console.log('sample', p.segCount, 'segs', p.moveCount, 'moves', (p.meta.totalTime / 3600).toFixed(2), 'h', p.toolChanges.length, 'changes', p.meta.bbox);
  });
});
