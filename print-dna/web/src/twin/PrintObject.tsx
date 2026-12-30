import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useApp } from '../store/useApp';
import { twin, segsThroughLayer } from '../sim/playback';
import { makeExtrusionGeometries, makeGhostMaterial, makeSolidMaterial, makeTravelGeometry, makeUniforms } from './extrusion';
import type { ParsedPrint } from '../gcode/parser';

/** 적층되는 출력물. 베드 그룹의 자식으로 들어가며 좌표는 G-code 좌표(mm) 그대로다. */
export function PrintObject({ print }: { print: ParsedPrint }) {
  const view = useApp(s => s.view);
  const slots = useApp(s => s.slots);
  const uniforms = useMemo(makeUniforms, []);
  const geo = useMemo(() => makeExtrusionGeometries(print), [print]);
  const solidMat = useMemo(() => makeSolidMaterial(uniforms), [uniforms]);
  const ghostMat = useMemo(() => makeGhostMaterial(uniforms), [uniforms]);
  const travel = useMemo(() => (view.travel ? makeTravelGeometry(print) : null), [print, view.travel]);
  const ghostRef = useRef<THREE.Mesh>(null);

  useEffect(() => () => { geo.solid.dispose(); geo.ghost.dispose(); }, [geo]);
  useEffect(() => () => { travel?.geometry.dispose(); }, [travel]);
  useEffect(() => {
    slots.forEach((s, i) => uniforms.uTool.value[i]?.set(s.color));
    // 슬롯 수보다 많은 툴은 슬라이서 색 → 없으면 회색
    for (let i = slots.length; i < 8; i++) uniforms.uTool.value[i].set(print.meta.colors[i] ?? '#8A93A0');
  }, [slots, uniforms, print]);
  useEffect(() => {
    uniforms.uMode.value = view.colorMode === 'filament' ? 0 : view.colorMode === 'feature' ? 1 : 2;
    uniforms.uThin.value = view.renderMode === 'path' ? 0.22 : 1;
    uniforms.uMaxZ.value = print.meta.bbox[5] || 1; uniforms.uLayerH.value = print.meta.layerHeight;
    solidMat.wireframe = view.renderMode === 'wire';
  }, [view.colorMode, view.renderMode, print, uniforms, solidMat]);

  useFrame(() => {
    const scrub = useApp.getState().view.scrubLayer;
    let count: number, layer: number;
    if (scrub != null) { count = segsThroughLayer(print, scrub); layer = scrub; }
    else { count = twin.printed; layer = twin.layer; }
    uniforms.uCount.value = count;
    geo.solid.instanceCount = Math.min(print.segCount, Math.ceil(count));
    const done = count >= print.segCount;
    uniforms.uCurZ.value = layer >= 1 && !done ? print.layerZ[Math.min(layer, print.layerCount) - 1] : -999;
    const showGhost = useApp.getState().view.ghost && !done;
    if (ghostRef.current) ghostRef.current.visible = showGhost;
    geo.ghost.instanceCount = showGhost ? print.segCount : 0;
    if (travel) {
      // 대략적인 이동 경로 표시 범위: 현재 압출 수에 해당하는 이동까지
      const mv = scrub != null ? (scrub >= print.layerCount ? print.moveCount : print.layerMoveStart[scrub]) : approxMove(print, count);
      travel.geometry.setDrawRange(0, travel.before[mv] * 2);
    }
  });

  return (
    <group>
      <mesh geometry={geo.solid} material={solidMat} frustumCulled={false} />
      <mesh ref={ghostRef} geometry={geo.ghost} material={ghostMat} frustumCulled={false} renderOrder={2} />
      {travel && (
        <lineSegments geometry={travel.geometry} frustumCulled={false}>
          <lineBasicMaterial color="#19d3ff" transparent opacity={0.28} depthWrite={false} />
        </lineSegments>
      )}
    </group>
  );
}

let hint = 0;
function approxMove(p: ParsedPrint, count: number) {
  // moveExt 는 단조 증가 → 이진 탐색
  let lo = 0, hi = p.moveCount; const c = Math.floor(count);
  if (p.moveExt[hint] === c) return hint;
  while (lo < hi) { const m = (lo + hi) >>> 1; if (p.moveExt[m] < c) lo = m + 1; else hi = m; }
  hint = lo; return lo;
}
