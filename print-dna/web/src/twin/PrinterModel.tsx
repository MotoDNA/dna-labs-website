import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useApp } from '../store/useApp';
import { getPrinter, type PrinterProfile } from '../core/printers';
import { twin } from '../sim/playback';
import { gcodeOffset, machineDims, nozzleWorld, TABLE } from './layout';
import { PrintObject } from './PrintObject';
import { stl } from './stl';

type Mats = ReturnType<typeof useMats>;
function useMats(opacity: number) {
  return useMemo(() => {
    const t = opacity < 0.995;
    const mk = (color: string, metalness: number, roughness: number) => new THREE.MeshStandardMaterial({ color, metalness, roughness, transparent: t, opacity, depthWrite: !t || opacity > 0.5 });
    return {
      body: mk('#2c3036', 0.6, 0.42), dark: mk('#15171a', 0.4, 0.55), metal: mk('#9aa3ad', 0.95, 0.25), rail: mk('#5d6670', 0.9, 0.3),
      bed: mk('#26251f', 0.25, 0.7), accent: new THREE.MeshStandardMaterial({ color: '#00e5ff', emissive: '#00e5ff', emissiveIntensity: 1.6, transparent: t, opacity }),
      glass: new THREE.MeshPhysicalMaterial({ color: '#9fd8e6', transparent: true, opacity: 0.07 * opacity + 0.01, roughness: 0.1, metalness: 0, depthWrite: false, side: THREE.DoubleSide }),
      flange: new THREE.MeshStandardMaterial({ color: '#22262b', metalness: 0.2, roughness: 0.5, transparent: true, opacity: 0.55 * opacity }),
    };
  }, [opacity]);
}

const Box = ({ s, p, m }: { s: [number, number, number]; p: [number, number, number]; m: THREE.Material }) => (
  <mesh position={p} material={m}><boxGeometry args={s} /></mesh>
);
/** Z 축 방향 원기둥 */
const Rod = ({ r, h, p, m }: { r: number; h: number; p: [number, number, number]; m: THREE.Material }) => (
  <mesh position={p} rotation={[Math.PI / 2, 0, 0]} material={m}><cylinderGeometry args={[r, r, h, 20]} /></mesh>
);

function Spool({ color, active, m, r = 80, w = 58 }: { color: string; active: boolean; m: Mats; r?: number; w?: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => { if (ref.current && active && twin.extruding) ref.current.rotation.y -= dt * 0.9; });
  return (
    <group ref={ref}>
      {/* 축이 로컬 Y */}
      <mesh><cylinderGeometry args={[r * 0.84, r * 0.84, w - 6, 48]} /><meshStandardMaterial color={color} roughness={0.38} metalness={0.05} /></mesh>
      {[-1, 1].map(s => <mesh key={s} position={[0, s * (w / 2 - 1.5), 0]} material={m.flange}><cylinderGeometry args={[r, r, 3, 48]} /></mesh>)}
      <mesh material={m.dark}><cylinderGeometry args={[r * 0.3, r * 0.3, w + 1, 24]} /></mesh>
      {active && <mesh position={[0, w / 2 + 0.5, 0]} rotation={[Math.PI / 2, 0, 0]} material={m.accent}><torusGeometry args={[r * 0.36, 1.6, 8, 40]} /></mesh>}
    </group>
  );
}

function Head({ m, color }: { m: Mats; color: string }) {
  const glow = useRef<THREE.Mesh>(null);
  useFrame(() => { if (glow.current) glow.current.visible = twin.extruding; });
  // 원점 = 노즐 끝
  return (
    <group>
      <mesh position={[0, 0, 3]} rotation={[-Math.PI / 2, 0, 0]} material={m.metal}><cylinderGeometry args={[0.5, 3.2, 6, 16]} /></mesh>
      <Box s={[16, 14, 9]} p={[0, 0, 10.5]} m={m.metal} />
      <Box s={[46, 44, 50]} p={[0, 2, 41]} m={m.body} />
      <Box s={[46.4, 1.2, 2]} p={[0, -20, 30]} m={m.accent} />
      <Box s={[30, 2, 30]} p={[0, -20.6, 46]} m={m.dark} />
      <mesh position={[0, -21.8, 46]} rotation={[Math.PI / 2, 0, 0]} material={m.rail}><cylinderGeometry args={[11, 11, 1.5, 24]} /></mesh>
      <mesh ref={glow} position={[0, 0, 0.3]}><sphereGeometry args={[1.3, 12, 12]} /><meshBasicMaterial color={color} /></mesh>
    </group>
  );
}

function Bed({ p, m }: { p: PrinterProfile; m: Mats }) {
  const [vx, vy] = p.volume;
  const grid = useMemo(() => {
    const pts: number[] = []; const step = 20;
    for (let x = -Math.floor(vx / 2 / step) * step; x <= vx / 2; x += step) pts.push(x, -vy / 2, 0.08, x, vy / 2, 0.08);
    for (let y = -Math.floor(vy / 2 / step) * step; y <= vy / 2; y += step) pts.push(-vx / 2, y, 0.08, vx / 2, y, 0.08);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); return g;
  }, [vx, vy]);
  return (
    <group>
      <Box s={[vx + 10, vy + 10, 3]} p={[0, 0, -1.5]} m={m.bed} />
      <lineSegments geometry={grid}><lineBasicMaterial color="#6b6a63" transparent opacity={0.35} /></lineSegments>
      <Box s={[vx - 16, vy - 16, 9]} p={[0, 0, -7.5]} m={m.dark} />
    </group>
  );
}

function FilamentTube({ from, color, head }: { from: THREE.Vector3; color: string; head: THREE.Vector3 }) {
  const line = useMemo(() => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(25 * 3), 3));
    return new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 }));
  }, []);
  const curve = useMemo(() => new THREE.QuadraticBezierCurve3(), []);
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    (line.material as THREE.LineBasicMaterial).color.set(color);
    curve.v0.copy(from); curve.v2.set(head.x, head.y + 2, head.z + 66);
    curve.v1.set((from.x + head.x) / 2, (from.y + head.y) / 2, Math.max(from.z, head.z + 66) + 110);
    const a = line.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < 25; i++) { curve.getPoint(i / 24, v); a.setXYZ(i, v.x, v.y, v.z); }
    a.needsUpdate = true;
  });
  return <primitive object={line} frustumCulled={false} />;
}

export function PrinterModel() {
  const printerId = useApp(s => s.printerId);
  const print = useApp(s => s.print);
  const stlName = useApp(s => s.stlName);
  const slots = useApp(s => s.slots);
  const activeSlot = useApp(s => s.telemetry.activeSlot);
  const { frameOpacity, showFrame, objectOnly } = useApp(s => s.view);
  const p = getPrinter(printerId);
  const d = machineDims(p);
  const m = useMats(frameOpacity);
  const off = useMemo(() => gcodeOffset(p, print), [p, print]);
  const root = useRef<THREE.Group>(null), bed = useRef<THREE.Group>(null), head = useRef<THREE.Group>(null), beam = useRef<THREE.Group>(null);
  const headPos = useMemo(() => new THREE.Vector3(), []);
  const cx = p.kinematics === 'corexy';
  const frameVisible = showFrame && !objectOnly;
  const activeColor = slots[Math.max(0, activeSlot - 1)]?.color ?? '#ffffff';

  // 멀티컬러 장치(또는 스풀 홀더) 위치
  const nSp = Math.max(1, p.slots), spW = 62;
  const top = p.mmu === 'top';
  const rackX = d.hw + 125, spZ = TABLE + 80 + 16;
  const spoolPos = (i: number): [number, number, number] => top
    ? [(i - (nSp - 1) / 2) * (spW + 6), 10, d.zTop + 92]
    : [rackX, (i - (nSp - 1) / 2) * (spW + 6), spZ];
  const feed = useMemo(() => {
    const sp = spoolPos(Math.max(0, Math.min(nSp - 1, activeSlot - 1)));
    return top ? new THREE.Vector3(sp[0], sp[1] + 60, sp[2] + 20) : new THREE.Vector3(sp[0] - 40, sp[1], sp[2] + 96);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSlot, printerId]);

  useFrame(() => {
    const hx = twin.head[0] + off.x, hy = twin.head[1] + off.y, hz = Math.max(0, twin.head[2]);
    if (objectOnly) { bed.current?.position.set(0, 0, 0); headPos.set(hx, hy, hz); }
    else if (cx) {
      bed.current?.position.set(0, 0, d.ZT - hz);
      headPos.set(hx, hy, d.ZT);
      beam.current?.position.set(0, hy, 0);
    } else {
      bed.current?.position.set(0, -hy, 0);
      headPos.set(hx, 0, hz);
      beam.current?.position.set(0, 0, hz);
    }
    head.current?.position.copy(headPos);
    nozzleWorld.set(headPos.x, headPos.z, -headPos.y);
  });

  return (
    <group ref={root} rotation={[-Math.PI / 2, 0, 0]}>
      {/* 베드 + 출력물 (항상 표시) */}
      <group ref={bed}>
        <Bed p={p} m={m} />
        {print && <group position={[off.x, off.y, 0]}><PrintObject print={print} /></group>}
        {stlName && stl.geometry && (
          <mesh geometry={stl.geometry} renderOrder={3}>
            <meshPhysicalMaterial color="#7fe9ff" transparent opacity={0.22} roughness={0.25} depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
        )}
      </group>

      <group visible={!objectOnly}>
        <group ref={head}><Head m={m} color={activeColor} /></group>
        <FilamentTube from={feed} color={activeColor} head={headPos} />
      </group>

      <group visible={frameVisible}>
        {cx ? (
          <>
            <Box s={[d.hw * 2, d.hd * 2, 60]} p={[0, 0, -30]} m={m.body} />
            <Box s={[70, 1.5, 30]} p={[d.hw - 70, -d.hd - 0.6, -30]} m={m.dark} />
            <Box s={[d.hw * 2 - 20, 1.2, 1.6]} p={[0, -d.hd - 0.5, -4]} m={m.accent} />
            {[-1, 1].flatMap(sx => [-1, 1].map(sy => <Box key={`${sx}${sy}`} s={[24, 24, d.zTop]} p={[sx * (d.hw - 12), sy * (d.hd - 12), d.zTop / 2]} m={m.body} />))}
            {[-1, 1].map(s => <Box key={`tx${s}`} s={[d.hw * 2, 24, 24]} p={[0, s * (d.hd - 12), d.zTop - 12]} m={m.body} />)}
            {[-1, 1].map(s => <Box key={`ty${s}`} s={[24, d.hd * 2, 24]} p={[s * (d.hw - 12), 0, d.zTop - 12]} m={m.body} />)}
            {[-1, 1].map(s => <Box key={`ry${s}`} s={[9, d.hd * 2 - 48, 9]} p={[s * (d.hw - 32), 0, d.ZT + 66]} m={m.rail} />)}
            {[-1, 1].map(s => <Rod key={`z${s}`} r={5} h={d.ZT} p={[s * (d.vx / 2 - 30), d.hd - 34, d.ZT / 2]} m={m.metal} />)}
            <Rod r={4} h={d.ZT} p={[0, -d.hd + 34, d.ZT / 2]} m={m.metal} />
            <group ref={beam}>
              <Box s={[d.hw * 2 - 56, 14, 14]} p={[0, 26, d.ZT + 66]} m={m.rail} />
              {[-1, 1].map(s => <Box key={s} s={[20, 34, 22]} p={[s * (d.hw - 32), 20, d.ZT + 66]} m={m.dark} />)}
            </group>
            {p.enclosed && (
              <>
                {[-1, 1].map(s => <Box key={`g${s}`} s={[1, d.hd * 2 - 48, d.zTop - 24]} p={[s * (d.hw - 2), 0, (d.zTop - 24) / 2]} m={m.glass} />)}
                <Box s={[d.hw * 2 - 48, 1, d.zTop - 24]} p={[0, d.hd - 2, (d.zTop - 24) / 2]} m={m.glass} />
                <Box s={[d.hw * 2 - 48, 1, d.zTop - 24]} p={[0, -d.hd + 2, (d.zTop - 24) / 2]} m={m.glass} />
                <Box s={[d.hw * 2, d.hd * 2, 4]} p={[0, 0, d.zTop + 2]} m={m.body} />
              </>
            )}
          </>
        ) : (
          <>
            <Box s={[d.vx + 70, d.hd * 2, 38]} p={[0, 20, TABLE + 19]} m={m.body} />
            <Box s={[60, 1.5, 22]} p={[d.vx / 2 - 20, 20 - d.hd - 0.6, TABLE + 20]} m={m.dark} />
            <Box s={[d.vx + 50, 1.2, 1.6]} p={[0, 20 - d.hd - 0.5, TABLE + 34]} m={m.accent} />
            {[-1, 1].map(s => <Box key={`yr${s}`} s={[10, d.vy * 2 + 20, 8]} p={[s * 50, 0, -16]} m={m.rail} />)}
            {[-1, 1].map(s => <Box key={`zp${s}`} s={[34, 44, d.zTop - TABLE]} p={[s * (d.hw + 6), 30, (d.zTop + TABLE) / 2]} m={m.body} />)}
            <Box s={[d.hw * 2 + 46, 44, 26]} p={[0, 30, d.zTop - 13]} m={m.body} />
            {[-1, 1].map(s => <Rod key={`zs${s}`} r={4} h={d.zTop - 40} p={[s * (d.hw + 6), 4, (d.zTop - 40) / 2]} m={m.metal} />)}
            <group ref={beam}>
              <Box s={[d.hw * 2 + 30, 16, 22]} p={[0, 30, 58]} m={m.rail} />
              {[-1, 1].map(s => <Box key={s} s={[40, 40, 40]} p={[s * (d.hw + 6), 26, 58]} m={m.dark} />)}
            </group>
          </>
        )}

        {/* 필라멘트 스풀 / 멀티컬러 장치 */}
        {top ? (
          <group>
            <Box s={[nSp * (spW + 6) + 30, 200, 14]} p={[0, 10, d.zTop + 12]} m={m.body} />
            <Box s={[nSp * (spW + 6) + 30, 200, 150]} p={[0, 10, d.zTop + 94]} m={m.glass} />
          </group>
        ) : (
          <group>
            <Box s={[150, nSp * (spW + 6) + 24, 12]} p={[rackX, 0, TABLE + 6]} m={m.body} />
            {[-1, 1].map(s => <Box key={s} s={[12, nSp * (spW + 6) + 10, 10]} p={[rackX + s * 46, 0, TABLE + 17]} m={m.rail} />)}
            {p.slots > 1 && <Box s={[60, nSp * (spW + 6) + 24, 26]} p={[rackX - 46, 0, spZ + 96]} m={m.body} />}
            {p.slots > 1 && <Box s={[12, 14, spZ + 84 - TABLE]} p={[rackX - 70, 0, (spZ + 84 + TABLE) / 2]} m={m.body} />}
          </group>
        )}
        {slots.slice(0, nSp).map((s, i) => (
          <group key={s.id} position={spoolPos(i)} rotation={top ? [0, 0, Math.PI / 2] : [0, 0, 0]}>
            <Spool color={s.color} active={activeSlot === s.id} m={m} r={top ? 68 : 80} w={spW} />
          </group>
        ))}
      </group>
    </group>
  );
}
