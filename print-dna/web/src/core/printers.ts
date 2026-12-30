/**
 * 프린터 프로필. 기종을 추가하려면 이 목록에 항목 하나만 더하면 된다.
 * 치수는 제조사 공개 사양(출력 크기)을 따르고, 외형은 구조를 참고한 절차적 모델이다(CAD 정밀 모델 아님).
 */
export type Kinematics =
  /** 헤드가 X·Y로 움직이고 베드가 Z로 내려가는 방식 */
  | 'corexy'
  /** 베드가 Y로, 헤드가 X·Z로 움직이는 방식(일명 베드슬링어) */
  | 'bedslinger';

/** 연결 방식. implemented=false 인 방식은 아직 실제 연결을 지원하지 않는다. */
export type Protocol = 'flashforge-http' | 'moonraker' | 'bambu-mqtt' | 'prusalink' | 'none';

export interface PrinterProfile {
  id: string;
  brand: string;
  model: string;
  kinematics: Kinematics;
  volume: [number, number, number];      // X, Y, Z (mm)
  /** G-code 원점: 베드 중앙 또는 앞-왼쪽 모서리 */
  origin: 'center' | 'corner';
  enclosed: boolean;
  slots: number;                          // 멀티컬러 슬롯 수 (1 = 단색)
  /** 멀티컬러 장치 위치 */
  mmu: 'side' | 'top' | 'none';
  mmuName: string;
  protocol: Protocol;
}

export const PRINTERS: PrinterProfile[] = [
  { id: 'ff-ad5x', brand: 'Flashforge', model: 'AD5X', kinematics: 'corexy', volume: [220, 220, 220], origin: 'center', enclosed: false, slots: 4, mmu: 'side', mmuName: 'IFS', protocol: 'flashforge-http' },
  { id: 'ff-ad5m', brand: 'Flashforge', model: 'Adventurer 5M', kinematics: 'corexy', volume: [220, 220, 220], origin: 'center', enclosed: false, slots: 1, mmu: 'none', mmuName: '', protocol: 'flashforge-http' },
  { id: 'ff-ad5mpro', brand: 'Flashforge', model: 'Adventurer 5M Pro', kinematics: 'corexy', volume: [220, 220, 220], origin: 'center', enclosed: true, slots: 1, mmu: 'none', mmuName: '', protocol: 'flashforge-http' },
  { id: 'bbl-a1', brand: 'Bambu Lab', model: 'A1', kinematics: 'bedslinger', volume: [256, 256, 256], origin: 'corner', enclosed: false, slots: 4, mmu: 'side', mmuName: 'AMS lite', protocol: 'bambu-mqtt' },
  { id: 'bbl-a1mini', brand: 'Bambu Lab', model: 'A1 mini', kinematics: 'bedslinger', volume: [180, 180, 180], origin: 'corner', enclosed: false, slots: 4, mmu: 'side', mmuName: 'AMS lite', protocol: 'bambu-mqtt' },
  { id: 'bbl-p1s', brand: 'Bambu Lab', model: 'P1S', kinematics: 'corexy', volume: [256, 256, 256], origin: 'corner', enclosed: true, slots: 4, mmu: 'top', mmuName: 'AMS', protocol: 'bambu-mqtt' },
  { id: 'bbl-x1c', brand: 'Bambu Lab', model: 'X1 Carbon', kinematics: 'corexy', volume: [256, 256, 256], origin: 'corner', enclosed: true, slots: 4, mmu: 'top', mmuName: 'AMS', protocol: 'bambu-mqtt' },
  { id: 'cr-k1', brand: 'Creality', model: 'K1', kinematics: 'corexy', volume: [220, 220, 250], origin: 'corner', enclosed: true, slots: 1, mmu: 'none', mmuName: '', protocol: 'moonraker' },
  { id: 'cr-k1max', brand: 'Creality', model: 'K1 Max', kinematics: 'corexy', volume: [300, 300, 300], origin: 'corner', enclosed: true, slots: 1, mmu: 'none', mmuName: '', protocol: 'moonraker' },
  { id: 'cr-e3v3', brand: 'Creality', model: 'Ender-3 V3', kinematics: 'corexy', volume: [220, 220, 250], origin: 'corner', enclosed: false, slots: 1, mmu: 'none', mmuName: '', protocol: 'moonraker' },
  { id: 'cr-e3v3se', brand: 'Creality', model: 'Ender-3 V3 SE', kinematics: 'bedslinger', volume: [220, 220, 250], origin: 'corner', enclosed: false, slots: 1, mmu: 'none', mmuName: '', protocol: 'none' },
  { id: 'pr-mk4s', brand: 'Prusa', model: 'MK4S', kinematics: 'bedslinger', volume: [250, 210, 220], origin: 'corner', enclosed: false, slots: 1, mmu: 'none', mmuName: '', protocol: 'prusalink' },
  { id: 'pr-coreone', brand: 'Prusa', model: 'CORE One', kinematics: 'corexy', volume: [250, 220, 270], origin: 'corner', enclosed: true, slots: 1, mmu: 'none', mmuName: '', protocol: 'prusalink' },
  { id: 'el-neptune4', brand: 'Elegoo', model: 'Neptune 4 Pro', kinematics: 'bedslinger', volume: [225, 225, 265], origin: 'corner', enclosed: false, slots: 1, mmu: 'none', mmuName: '', protocol: 'moonraker' },
  { id: 'an-kobra3', brand: 'Anycubic', model: 'Kobra 3 Combo', kinematics: 'bedslinger', volume: [250, 250, 260], origin: 'corner', enclosed: false, slots: 4, mmu: 'side', mmuName: 'ACE Pro', protocol: 'none' },
  { id: 'generic-corexy', brand: '일반', model: 'CoreXY (Klipper)', kinematics: 'corexy', volume: [250, 250, 250], origin: 'corner', enclosed: false, slots: 1, mmu: 'none', mmuName: '', protocol: 'moonraker' },
  { id: 'generic-bed', brand: '일반', model: '베드슬링어 (Klipper)', kinematics: 'bedslinger', volume: [220, 220, 250], origin: 'corner', enclosed: false, slots: 1, mmu: 'none', mmuName: '', protocol: 'moonraker' },
];

/** 실제 연결 코드가 구현된 방식 (구현만 된 것이며, 실기 검증 여부는 별도 표시) */
export const IMPLEMENTED_PROTOCOLS: Protocol[] = ['flashforge-http'];

export const PROTOCOL_LABEL: Record<Protocol, string> = {
  'flashforge-http': 'Flashforge LAN (HTTP 8898)',
  'moonraker': 'Klipper / Moonraker',
  'bambu-mqtt': 'Bambu LAN (MQTT)',
  'prusalink': 'PrusaLink',
  'none': '로컬 연결 미지원',
};

export const getPrinter = (id: string) => PRINTERS.find(p => p.id === id) ?? PRINTERS[0];

export const DEMO_SLOTS = [
  { id: 1, material: 'PLA', color: '#16181B', hasFilament: true },   // Black
  { id: 2, material: 'PLA', color: '#F2F2EE', hasFilament: true },   // White
  { id: 3, material: 'PLA', color: '#FF6A13', hasFilament: true },   // Orange
  { id: 4, material: 'PLA', color: '#0B5D3B', hasFilament: true },   // Deep Green
];
