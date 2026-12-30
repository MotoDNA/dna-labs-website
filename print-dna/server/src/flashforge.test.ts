import test from 'node:test';
import assert from 'node:assert/strict';
import { maskSecrets, normalizeDetail } from './flashforge.ts';

test('detail → telemetry', () => {
  const n = normalizeDetail({ status: 'printing', printFileName: 'a.3mf', printProgress: 0.42, printLayer: 10, targetPrintLayer: 50, printDuration: 600, estimatedTime: 900,
    rightTemp: 219.6, rightTargetTemp: 220, platTemp: 60, platTargetTemp: 60, coordinate: [1, 2, 3], hasMatlStation: 1,
    matlStationInfo: { currentSlot: 3, slotInfos: [{ slotId: 1, hasFilament: true, materialName: 'PLA', materialColor: '#ffffff;x' }] }, firmwareVersion: '1.2.1' });
  assert.equal(n.telemetry.status, 'printing'); assert.equal(n.telemetry.progress, 0.42); assert.equal(n.telemetry.posQuality, 'LIVE');
  assert.deepEqual(n.telemetry.pos, [1, 2, 3]); assert.equal(n.telemetry.activeSlot, 3); assert.equal(n.slots?.[0].color, '#FFFFFF');
});
test('좌표가 없으면 LIVE 로 표시하지 않는다', () => {
  const n = normalizeDetail({ status: 'ready' });
  assert.equal(n.telemetry.posQuality, 'NONE'); assert.equal(n.telemetry.status, 'idle'); assert.equal(n.slots, null);
});
test('인증 정보 마스킹', () => {
  const m = maskSecrets({ detail: { macAddr: 'AA:BB:CC', flashRegisterCode: 'XYZ123', name: 'p' }, serialNumber: 'SN12345' });
  assert.equal(m.detail.name, 'p'); assert.ok(!JSON.stringify(m).includes('XYZ123') && !JSON.stringify(m).includes('SN12345'));
});
