// Önce ağ (tarayıcı önbelleği atlanır, güncelleme hemen gelir), olmazsa kayıtlı kopya: internet yokken de sayfa açılır.
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open('tablet').then(function (c) { return c.addAll(['./', 'ayar.js', 'tablet.js']); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, {cache: 'no-cache'}).then(function (r) {
    if (r.ok) { var k = r.clone(); e.waitUntil(caches.open('tablet').then(function (c) { return c.put(e.request, k); })); }
    return r;
  }).catch(function () { return caches.match(e.request, {ignoreSearch: true}); }));
});
