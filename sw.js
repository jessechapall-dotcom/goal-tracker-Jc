/*
 * Service worker: caches the app shell for offline use and shows local notifications.
 * Bump CACHE_VERSION whenever any shipped file changes so clients pick up the update.
 */
importScripts('js/version.js');
var CACHE_VERSION = 'goal-tracker-v' + self.APP_VERSION;
var SHELL = [
  './', 'index.html', 'styles.css', 'manifest.json', 'js/version.js',
  'js/schema.js', 'js/store.js', 'js/logic.js', 'js/ui.js', 'js/adapt.js', 'js/sync.js', 'js/train.js', 'js/phone.js', 'js/progress.js', 'js/plan.js', 'js/polish.js', 'js/app.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'
];

// Install: fetch every file straight from the network ({cache:'reload'} skips the browser's HTTP cache, which GitHub Pages
// fills for 10 minutes), so a new version can never be filled with old files.
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE_VERSION).then(function (c) {
    return Promise.all(SHELL.map(function (u) {
      return fetch(u, { cache: 'reload' }).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return c.put(u, r); });
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE_VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Network-first: online you always get the newest files (revalidated, so it is cheap); offline, or if the network takes
// more than 4 seconds, the saved copy is used. Your data lives in localStorage and is never touched by updates.
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  var cached = function () { return caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()); }); };
  var net = fetch(req.url, { cache: 'no-cache' }).then(function (res) {
    if (res.ok) { var copy = res.clone(); caches.open(CACHE_VERSION).then(function (c) { c.put(req.url, copy); }); }
    return res;
  });
  var slow = new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 4000); });
  e.respondWith(Promise.race([net, slow]).then(function (res) { return res || cached(); }).catch(cached));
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
