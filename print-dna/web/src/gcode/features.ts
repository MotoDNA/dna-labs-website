/** 압출 종류(피처 타입). 색상 모드·통계에 쓴다. */
export const FEATURES = [
  { key: 'unknown', label: '기타', color: '#8A93A0' },
  { key: 'outer', label: '외벽', color: '#FF8A3D' },
  { key: 'inner', label: '내벽', color: '#F4C542' },
  { key: 'infill', label: '인필', color: '#C0463A' },
  { key: 'solid', label: '솔리드 인필', color: '#B565D8' },
  { key: 'top', label: '상단 표면', color: '#E8504F' },
  { key: 'bottom', label: '하단 표면', color: '#7E6BD6' },
  { key: 'bridge', label: '브리지', color: '#4E8BE8' },
  { key: 'support', label: '서포트', color: '#3FB870' },
  { key: 'skirt', label: '스커트/브림', color: '#2EC4B6' },
  { key: 'tower', label: '퍼지 타워', color: '#9FB4C7' },
  { key: 'gap', label: '갭 필', color: '#E0E0E0' },
] as const;

export const F = { unknown: 0, outer: 1, inner: 2, infill: 3, solid: 4, top: 5, bottom: 6, bridge: 7, support: 8, skirt: 9, tower: 10, gap: 11 };

/** Orca / Bambu / Prusa / Cura 의 ;TYPE: 이름을 공통 타입으로 변환 */
export function featureFromName(raw: string): number {
  const s = raw.trim().toLowerCase();
  if (s.includes('prime') || s.includes('wipe tower') || s.includes('purge')) return F.tower;
  if (s.includes('support')) return F.support;
  if (s.includes('skirt') || s.includes('brim')) return F.skirt;
  if (s.includes('bridge')) return F.bridge;
  if (s.includes('gap')) return F.gap;
  if (s.includes('top')) return F.top;
  if (s.includes('bottom')) return F.bottom;
  if (s === 'skin') return F.top;
  if (s.includes('solid')) return F.solid;
  if (s.includes('infill') || s === 'fill') return F.infill;
  if (s.includes('outer') || s.includes('external') || s.includes('overhang')) return F.outer;
  if (s.includes('inner') || s === 'perimeter' || s.includes('wall')) return F.inner;
  return F.unknown;
}
