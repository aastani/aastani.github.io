// کش ساده‌ی فایل‌های خود سایت (نه API) تا بازدیدهای بعدی فوری باز شوند و آفلاین هم پوسته نمایش داده شود.
var CACHE = "getprices-v3";
var FILES = [
  "./", "index.html", "styles.css", "app.js", "manifest.json",
  "font/sans.woff2", "font/medium.woff2", "images/icon.svg",
];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }));
  self.skipWaiting();
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    })
  );
  self.clients.claim();
});

// stale-while-revalidate فقط برای فایل‌های هم‌مبدأ
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(function (cache) {
      return cache.match(req).then(function (hit) {
        var net = fetch(req).then(function (res) {
          if (res.ok) cache.put(req, res.clone());
          return res;
        }).catch(function () { return hit; });
        return hit || net;
      });
    })
  );
});
