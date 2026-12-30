/**
 * 개발·테스트 전용 "가짜 프린터".
 * 공개 문서의 AD5X HTTP API 형식(/detail, /product, /gcodeList, /gcodeThumb)을 흉내 내어
 * 실제 장비 없이 서버 ↔ 화면 연결 과정을 시험한다. 실제 AD5X 의 동작을 보증하지 않는다.
 *   실행: npm run mock-printer   (시리얼 MOCK-SN-0001 / 체크 코드 12345678, 127.0.0.1:8898)
 */
import http from 'node:http';

const SN = 'MOCK-SN-0001', CODE = '12345678';
const FILE = process.env.MOCK_FILE ?? 'dna-helix-tower.gcode', LAYERS = Number(process.env.MOCK_LAYERS ?? 240), TOTAL = Number(process.env.MOCK_SECONDS ?? 1586);
const RATE = Number(process.env.MOCK_RATE ?? 20);            // 시간 배속
const WITH_COORD = process.env.MOCK_COORD !== '0';
const t0 = Date.now();

function detail() {
  const el = ((Date.now() - t0) / 1000) * RATE, heat = 20;
  const pt = Math.max(0, el - heat), progress = Math.min(1, pt / TOTAL);
  const status = el < heat ? 'heating' : progress >= 1 ? 'completed' : 'printing';
  const layer = Math.min(LAYERS, Math.floor(progress * LAYERS) + 1);
  const a = pt * 2.1;
  return {
    status, printFileName: status === 'completed' || el >= 0 ? FILE : '', printProgress: +progress.toFixed(4), printLayer: status === 'heating' ? 0 : layer, targetPrintLayer: LAYERS,
    printDuration: Math.round(pt), estimatedTime: Math.round(TOTAL - pt),
    rightTemp: el < heat ? 25 + (195 * el) / heat : 220 + Math.sin(el) * 0.4, rightTargetTemp: status === 'completed' ? 0 : 220, leftTemp: 0, leftTargetTemp: 0,
    platTemp: el < heat ? 25 + (35 * el) / heat : 60, platTargetTemp: status === 'completed' ? 0 : 60,
    coolingFanSpeed: status === 'printing' ? 100 : 0, currentPrintSpeed: status === 'printing' ? 120 : 0, printSpeedAdjust: 100,
    ...(WITH_COORD ? { coordinate: [+(18 * Math.cos(a)).toFixed(2), +(18 * Math.sin(a)).toFixed(2), +(layer * 0.2).toFixed(2)] } : {}),
    hasMatlStation: 1, matlStationInfo: { slotCnt: 4, currentSlot: 1 + (Math.floor(pt / 40) % 4), currentLoadSlot: 0, stateAction: 0, stateStep: 0,
      slotInfos: [['PLA', '#161616'], ['PLA', '#FFFFFF'], ['PLA', '#FF6A13'], ['PETG', '#0B5D3B']].map(([materialName, materialColor], i) => ({ slotId: i + 1, hasFilament: true, materialName, materialColor })) },
    errorCode: '', firmwareVersion: 'mock-1.2.1', name: 'AD5X (MOCK)', ipAddr: '127.0.0.1', macAddr: 'AA:BB:CC:DD:EE:FF', cameraStreamUrl: '', pid: '0026', doorStatus: 'close', lightStatus: 'open', nozzleCnt: 1,
  };
}

http.createServer((req, res) => {
  let body = '';
  req.on('data', c => (body += c));
  req.on('end', () => {
    const send = (o: unknown) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    let j: any = {}; try { j = JSON.parse(body || '{}'); } catch { return send({ code: -1, message: 'Parameters is error' }); }
    if (j.serialNumber !== SN) return send({ code: 1, message: 'SN is different' });
    if (j.checkCode !== CODE) return send({ code: 1, message: 'Access code is different' });
    if (req.url === '/detail') return send({ code: 0, message: 'Success', detail: detail() });
    if (req.url === '/product') return send({ code: 0, message: 'Success', product: { nozzleTempCtrlState: 1, chamberTempCtrlState: 0, platformTempCtrlState: 1, lightCtrlState: 1, internalFanCtrlState: 0, externalFanCtrlState: 0 } });
    if (req.url === '/gcodeList') return send({ code: 0, message: 'Success', gcodeList: [FILE], gcodeListDetail: [{ gcodeFileName: FILE, printingTime: TOTAL, gcodeToolCnt: 4, useMatlStation: true, totalFilamentWeight: 18 }] });
    if (req.url === '/gcodeThumb') return send({ code: 0, message: 'Success', imageData: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==' });
    // 조회 외의 경로는 흉내 내지 않는다
    send({ code: -1, message: 'Parameters is error' });
  });
}).listen(8898, '127.0.0.1', () => console.log(`가짜 프린터 실행 중 → 127.0.0.1:8898  시리얼 ${SN} / 체크 코드 ${CODE}`));
