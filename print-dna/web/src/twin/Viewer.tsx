import { Suspense, useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OC } from 'three-stdlib';
import { useApp } from '../store/useApp';
import { getPrinter } from '../core/printers';
import { machineDims, nozzleWorld, TABLE } from './layout';
import { PrinterModel } from './PrinterModel';

function Rig() {
  const controls = useRef<OC>(null);
  const { camera } = useThree();
  const printerId = useApp(s => s.printerId);
  const preset = useApp(s => s.view.camPreset);
  const objectOnly = useApp(s => s.view.objectOnly);
  const print = useApp(s => s.print);
  const goal = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  useEffect(() => {
    const p = getPrinter(printerId), d = machineDims(p);
    let cy = d.center, dist = Math.max(d.hw * 2 + 300, d.zTop - TABLE + 160) * 2.25, cx = p.mmu === 'top' ? 0 : 70;
    if (p.mmu === 'top') cy += 60;
    if (objectOnly) { const b = print?.meta.bbox; const h = b ? b[5] : 40; cy = h / 2; cx = 0; dist = Math.max(140, (b ? Math.max(b[3] - b[0], b[4] - b[1], h) : 80) * 3.4); }
    const t = new THREE.Vector3(cx, cy, 0);
    const o = { iso: [0.62, 0.42, 0.78], front: [0, 0.08, 1.15], side: [1.15, 0.08, 0], top: [0, 1.25, 0.001] }[preset.name];
    goal.current = { target: t, pos: new THREE.Vector3(t.x + o[0] * dist, t.y + o[1] * dist, t.z + o[2] * dist) };
  }, [printerId, preset, objectOnly, print]);

  useFrame((_, dt) => {
    const c = controls.current; if (!c) return;
    const k = 1 - Math.exp(-dt * 6);
    if (goal.current) {
      camera.position.lerp(goal.current.pos, k); c.target.lerp(goal.current.target, k);
      if (camera.position.distanceTo(goal.current.pos) < 0.5) goal.current = null;
    } else if (useApp.getState().view.follow && !useApp.getState().view.objectOnly) {
      const before = c.target.clone(); c.target.lerp(nozzleWorld, 1 - Math.exp(-dt * 3));
      camera.position.add(c.target.clone().sub(before));
    }
    c.update();
  });
  return <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={0.1} minDistance={30} maxDistance={2600} maxPolarAngle={Math.PI * 0.6} onStart={() => { goal.current = null; }} />;
}

export function Viewer() {
  return (
    <Canvas
      dpr={[1, 2]} gl={{ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false }}
      camera={{ fov: 32, near: 5, far: 8000, position: [700, 520, 900] }}
      onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.25; }}
    >
      <ambientLight intensity={0.55} />
      <hemisphereLight args={['#dfeeff', '#20242a', 1.1]} />
      <directionalLight position={[-200, 500, 800]} intensity={1.2} />
      <directionalLight position={[350, 700, 420]} intensity={2.1} />
      <directionalLight position={[-500, 300, -350]} intensity={0.7} color="#58dcff" />
      <Suspense fallback={null}>
        <Environment resolution={256} frames={1} environmentIntensity={1.3}>
          <color attach="background" args={['#050607']} />
          <Lightformer form="rect" intensity={3.2} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[12, 6, 1]} />
          <Lightformer form="rect" intensity={1.6} position={[-7, 2, 3]} rotation-y={Math.PI / 2} scale={[8, 4, 1]} />
          <Lightformer form="rect" intensity={1.1} position={[7, 3, -2]} rotation-y={-Math.PI / 2} scale={[8, 4, 1]} color="#8fe9ff" />
          <Lightformer form="ring" intensity={2} position={[0, 3, 8]} scale={3} />
        </Environment>
      </Suspense>
      <PrinterModel />
      <Floor />
      <Rig />
    </Canvas>
  );
}

function Floor() {
  const objectOnly = useApp(s => s.view.objectOnly);
  return (
    <group position={[0, objectOnly ? -6 : TABLE - 0.5, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh><circleGeometry args={[1500, 72]} /><meshStandardMaterial color="#15171b" roughness={0.85} metalness={0.1} /></mesh>
      <gridHelper args={[3000, 60, '#2a2f37', '#1d2026']} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.3]} />
    </group>
  );
}
