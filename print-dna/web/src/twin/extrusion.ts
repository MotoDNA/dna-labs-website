import * as THREE from 'three';
import type { ParsedPrint } from '../gcode/parser';
import { FEATURES } from '../gcode/features';

/**
 * 압출 경로 렌더러.
 * 세그먼트 하나 = GPU 인스턴스 하나. 시작점/끝점/폭/높이를 인스턴스 속성으로 넘기고
 * 정점 셰이더가 실제 비드(압출된 플라스틱 줄) 모양으로 펼친다.
 * "얼마나 출력됐는지"는 uCount 값 하나만 바꾸면 되므로 100만 세그먼트도 매 프레임 갱신 비용이 없다.
 */
export interface ExtrusionUniforms {
  uCount: { value: number }; uThin: { value: number }; uMode: { value: number };
  uMaxZ: { value: number }; uCurZ: { value: number }; uLayerH: { value: number };
  uTool: { value: THREE.Color[] }; uFeat: { value: THREE.Color[] };
}

const COMMON = /* glsl */ `
attribute vec3 iA; attribute vec3 iB; attribute vec4 iInfo;
uniform float uCount; uniform float uThin; uniform int uMode; uniform float uMaxZ; uniform float uCurZ; uniform float uLayerH;
uniform vec3 uTool[8]; uniform vec3 uFeat[12];
varying vec3 vCol; varying float vHi;
vec3 exHsv(float h){ vec3 k = clamp(abs(mod(h*6.0+vec3(0.0,4.0,2.0),6.0)-3.0)-1.0,0.0,1.0); return mix(vec3(1.0),k,0.75)*0.9; }
void exBasis(out vec3 dir, out vec3 side, out vec3 up, out float len){
  vec3 d = iB - iA; len = length(d); dir = d / max(len, 1e-6);
  vec2 s = vec2(-dir.y, dir.x); float sl = length(s);
  side = sl > 1e-5 ? vec3(s / sl, 0.0) : vec3(1.0, 0.0, 0.0);
  up = normalize(cross(dir, side));
}
vec3 exPosition(vec3 p, float ghost){
  vec3 dir, side, up; float len; exBasis(dir, side, up, len);
  float id = float(gl_InstanceID);
  float frac = clamp(uCount - id, 0.0, 1.0);
  float vis = ghost > 0.5 ? step(floor(uCount), id) : step(1e-4, frac);
  float f = ghost > 0.5 ? 1.0 : frac;
  float w = iInfo.z * uThin, h = iInfo.w * uThin;
  float along = p.x * len * f + (p.x * 2.0 - 1.0) * w * 0.42;
  int ti = int(iInfo.x + 0.5); int fi = int(iInfo.y + 0.5);
  vCol = uMode == 0 ? uTool[clamp(ti, 0, 7)] : uMode == 1 ? uFeat[clamp(fi, 0, 11)] : exHsv(0.62 - 0.62 * iA.z / max(uMaxZ, 0.001));
  vHi = (1.0 - step(uLayerH * 0.55, abs(iB.z - uCurZ))) * (1.0 - ghost);
  return iA + (dir * along + side * (p.y * w) + up * (p.z * h - h * 0.5)) * vis;
}`;

export function makeUniforms(): ExtrusionUniforms {
  return {
    uCount: { value: 0 }, uThin: { value: 1 }, uMode: { value: 0 }, uMaxZ: { value: 1 }, uCurZ: { value: -1 }, uLayerH: { value: 0.2 },
    uTool: { value: Array.from({ length: 8 }, () => new THREE.Color('#888')) },
    uFeat: { value: Array.from({ length: 12 }, (_, i) => new THREE.Color(FEATURES[i]?.color ?? '#888')) },
  };
}

export function makeSolidMaterial(u: ExtrusionUniforms) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.0, envMapIntensity: 1.4 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + COMMON)
      .replace('#include <beginnormal_vertex>', `
        vec3 exDir, exSide, exUp; float exLen; exBasis(exDir, exSide, exUp, exLen);
        vec3 objectNormal = normalize(exDir * normal.x + exSide * normal.y + exUp * normal.z);`)
      .replace('#include <begin_vertex>', 'vec3 transformed = exPosition(position, 0.0);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCol; varying float vHi;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( vCol, opacity );')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vCol * vHi * 0.45 + vec3(0.0, 0.55, 0.65) * vHi * 0.22;');
  };
  return m;
}

export function makeGhostMaterial(u: ExtrusionUniforms) {
  const m = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.055, depthWrite: false, color: '#9fdcec' });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + COMMON)
      .replace('#include <begin_vertex>', 'vec3 transformed = exPosition(position, 1.0);');
  };
  return m;
}

/** 단면이 둥글게 보이도록 법선을 부드럽게 잡은 단위 상자 (x: 0..1 길이, y/z: -0.5..0.5) */
function baseBox() {
  const g = new THREE.BufferGeometry();
  const pos: number[] = [], nor: number[] = [];
  for (const x of [0, 1]) for (const [y, z] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
    pos.push(x, y, z); const l = Math.hypot(y, z * 1.6); nor.push((x - 0.5) * 0.5, y / l, (z * 1.6) / l);
  }
  // 0-3: x=0 면, 4-7: x=1 면
  const idx = [0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0, 0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6];
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

export function makeExtrusionGeometries(p: ParsedPrint) {
  const base = baseBox();
  const iA = new THREE.InstancedBufferAttribute(p.segA, 3), iB = new THREE.InstancedBufferAttribute(p.segB, 3), iInfo = new THREE.InstancedBufferAttribute(p.segInfo, 4);
  const mk = () => {
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index; g.setAttribute('position', base.getAttribute('position')); g.setAttribute('normal', base.getAttribute('normal'));
    g.setAttribute('iA', iA); g.setAttribute('iB', iB); g.setAttribute('iInfo', iInfo);
    g.instanceCount = 0;
    return g;
  };
  return { solid: mk(), ghost: mk() };
}

/** 이동(비압출) 경로 선분 */
export function makeTravelGeometry(p: ParsedPrint) {
  const n = p.moveCount; let c = 0;
  for (let i = 0; i < n; i++) if (p.moveExt[i + 1] === p.moveExt[i]) c++;
  const a = new Float32Array(c * 6); const before = new Uint32Array(n + 1); let k = 0;
  for (let i = 0; i < n; i++) {
    before[i] = k;
    if (p.moveExt[i + 1] === p.moveExt[i]) { a.set(p.pts.subarray(i * 3, i * 3 + 6), k * 6); k++; }
  }
  before[n] = k;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  return { geometry: g, before };
}
