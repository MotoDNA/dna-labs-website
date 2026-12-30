// PRINT DNA 서비스 워커 — 앱 화면(정적 파일)만 캐시한다. 프린터 데이터(/api, /ws)는 절대 캐시하지 않는다.
const CACHE = 'printdna-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api') || u.pathname.startsWith('/ws')) return;
  const put = r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; };
  if (u.pathname.startsWith('/assets/') || u.pathname.startsWith('/samples/')) e.respondWith(caches.match(e.request).then(h => h || fetch(e.request).then(put)));
  else e.respondWith(fetch(e.request).then(put).catch(() => caches.match(e.request).then(h => h || caches.match('/'))));
});
