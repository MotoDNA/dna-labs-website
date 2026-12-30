/**
 * LAN 에서 Flashforge 프린터 찾기 (시도). 빈 UDP 패킷을 보내면 프린터가 자기 이름·시리얼을 답한다.
 * 응답 형식은 공개 라이브러리(ff-5mp-api) 문서를 따른 것으로, 실기 검증 전이다.
 * 공유기 설정(멀티캐스트 차단, 게스트 Wi-Fi 등)에 따라 못 찾을 수 있으므로 IP 수동 입력을 항상 함께 제공한다.
 */
import dgram from 'node:dgram';
import os from 'node:os';

export interface Found { ip: string; name: string; serialNumber: string; productId: number; httpPort: number; }

export function discoverFlashforge(waitMs = 3000): Promise<Found[]> {
  return new Promise(resolve => {
    const found = new Map<string, Found>();
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    const cstr = (b: Buffer, from: number, to: number) => { const e = b.indexOf(0, from); return b.subarray(from, e < 0 || e > to ? to : e).toString('utf8').trim(); };
    sock.on('message', (msg, rinfo) => {
      if (msg.length < 276) return; // 구형(Adventurer 3/4)은 HTTP API 가 없다
      found.set(rinfo.address, { ip: rinfo.address, name: cstr(msg, 0, 0x84), productId: msg.readUInt16BE(0x88), httpPort: msg.readUInt16BE(0x8e), serialNumber: cstr(msg, 0x92, msg.length) });
    });
    sock.on('error', () => { try { sock.close(); } catch { /* 이미 닫힘 */ } resolve([...found.values()]); });
    sock.bind(0, () => {
      try { sock.setBroadcast(true); } catch { /* 무시 */ }
      const empty = Buffer.alloc(0);
      const send = (port: number, addr: string) => sock.send(empty, port, addr, () => {});
      const ifaces = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal) as os.NetworkInterfaceInfo[];
      for (const i of ifaces) {
        try { sock.setMulticastInterface(i.address); } catch { /* 무시 */ }
        send(19000, '225.0.0.9'); send(8899, '225.0.0.9');
        // 서브넷 브로드캐스트 주소
        const ip = i.address.split('.').map(Number), mask = i.netmask.split('.').map(Number);
        send(48899, ip.map((o, k) => (o | (~mask[k] & 255))).join('.'));
      }
      send(48899, '255.255.255.255');
      setTimeout(() => { try { sock.close(); } catch { /* 무시 */ } resolve([...found.values()]); }, waitMs);
    });
  });
}
