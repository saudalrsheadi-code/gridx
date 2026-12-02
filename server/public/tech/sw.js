// عامل الخدمة: يحفظ واجهة البوابة لتعمل بلا اتصال. الطلبات إلى /api لا تُحفظ ولا تُعاد من الذاكرة أبداً.
const CACHE = 'gridx-tech-v1';
const SHELL = ['/tech/', '/tech/index.html', '/tech/app.js', '/tech/style.css', '/tech/manifest.webmanifest', '/tech/icon.svg', '/shared/base.css', '/fonts/ibm-plex-sans-arabic-arabic-400-normal.woff2', '/fonts/ibm-plex-sans-arabic-arabic-600-normal.woff2'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || u.pathname.startsWith('/api/') || e.request.method !== 'GET') return;
  // الشبكة أولاً (لتصل التحديثات)، والذاكرة عند انقطاع الاتصال
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('/tech/index.html'))));
});
