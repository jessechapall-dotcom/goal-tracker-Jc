/*
 * Service worker: caches the app shell for offline use and shows local notifications.
 * Bump CACHE_VERSION whenever any shipped file changes so clients pick up the update.
 */
var CACHE_VERSION = 'goal-tracker-v10';
var SHELL = [
  './', 'index.html', 'styles.css', 'manifest.json',
  'js/schema.js', 'js/store.js', 'js/logic.js', 'js/ui.js', 'js/adapt.js', 'js/sync.js', 'js/train.js', 'js/phone.js', 'js/progress.js', 'js/plan.js', 'js/app.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE_VERSION).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE_VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Cache-first for same-origin GETs, falling back to network; offline navigations get index.html.
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.match(req).then(function (hit) {
    return hit || fetch(req).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE_VERSION).then(function (c) { c.put(req, copy); });
      return res;
    }).catch(function () { return req.mode === 'navigate' ? caches.match('index.html') : Response.error(); });
  }));
});

// Tapping a notification focuses/opens the app.
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(function (list) {
    if (list.length) return list[0].focus();
    return self.clients.openWindow('./');
  }));
});

// STUB: real Web Push would arrive here once push-server/ is built (see push-server/worker.js).
self.addEventListener('push', function (e) {
  var data = {}; try { data = e.data ? e.data.json() : {}; } catch (err) {}
  e.waitUntil(self.registration.showNotification(data.title || 'Goal Tracker', { body: data.body || '', icon: 'icons/icon-192.png' }));
});
