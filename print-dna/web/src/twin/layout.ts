import * as THREE from 'three';
import type { PrinterProfile } from '../core/printers';
import type { ParsedPrint } from '../gcode/parser';

/** 기계 좌표계: 베드 중앙이 (0,0), Z 가 위. 단위 mm. 바닥(책상)은 z = TABLE. */
export const TABLE = -60;

export function machineDims(p: PrinterProfile) {
  const [vx, vy, vz] = p.volume;
  if (p.kinematics === 'corexy') {
    const hw = vx / 2 + 55, hd = vy / 2 + 55, ZT = vz + 40;
    return { vx, vy, vz, hw, hd, ZT, zTop: ZT + 95, center: ZT / 2 + 10 };
  }
  const hw = vx / 2 + 45, hd = vy / 2 + 70;
  return { vx, vy, vz, hw, hd, ZT: 0, zTop: vz + 150, center: vz / 2 };
}

/** G-code 좌표 → 기계 좌표 오프셋. 파일이 선택한 기종의 베드를 벗어나면 베드 중앙으로 옮겨 보여 준다. */
export function gcodeOffset(p: PrinterProfile, print: ParsedPrint | null): { x: number; y: number; recentered: boolean } {
  const [vx, vy] = p.volume;
  const base = p.origin === 'corner' ? { x: -vx / 2, y: -vy / 2 } : { x: 0, y: 0 };
  if (!print) return { ...base, recentered: false };
  const b = print.meta.bbox;
  const fits = b[0] + base.x >= -vx / 2 - 1 && b[3] + base.x <= vx / 2 + 1 && b[1] + base.y >= -vy / 2 - 1 && b[4] + base.y <= vy / 2 + 1;
  if (fits) return { ...base, recentered: false };
  return { x: -(b[0] + b[3]) / 2, y: -(b[1] + b[4]) / 2, recentered: true };
}

/** 노즐 끝의 월드 좌표 (헤드 추적 카메라용) */
export const nozzleWorld = new THREE.Vector3();
