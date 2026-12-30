import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { useApp } from '../store/useApp';

/** STL 은 "완성 모델 미리보기" 전용이다. 적층 과정은 항상 G-code 로만 그린다. */
export const stl: { geometry: THREE.BufferGeometry | null } = { geometry: null };

export async function loadStl(file: File) {
  const g = new STLLoader().parse(await file.arrayBuffer());
  g.computeBoundingBox(); const b = g.boundingBox!;
  g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -b.min.z);   // 베드 중앙, 바닥에 붙임
  g.computeVertexNormals();
  stl.geometry?.dispose(); stl.geometry = g;
  useApp.getState().set({ stlName: file.name });
  useApp.getState().log(`STL 미리보기: ${file.name}`);
}
export function clearStl() { stl.geometry?.dispose(); stl.geometry = null; useApp.getState().set({ stlName: '' }); }
