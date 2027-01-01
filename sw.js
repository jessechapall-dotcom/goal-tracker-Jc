/*
 * Service worker: caches the app shell for offline use and shows local notifications.
 * Bump CACHE_VERSION whenever any shipped file changes so clients pick up the update.
 */
importScripts('js/version.js');
var CACHE_VERSION = 'goal-tracker-v' + self.APP_VERSION;
var SHELL = [
  './', 'index.html', 'styles.css', 'manifest.json', 'js/version.js',
  'js/schema.js', 'js/store.js', 'js/logic.js', 'js/ui.js', 'js/adapt.js', 'js/sync.js', 'js/train.js', 'js/phone.js', 'js/progress.js', 'js/plan.js', 'js/push.js', 'js/polish.js', 'js/app.js',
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

// Closed-app reminders. The push server sends an EMPTY wake-up; the wording never leaves this device.
// The app keeps the next few days of reminders in the 'goal-tracker-push' cache; here we pick the one that is due.
self.addEventListener('push', function (e) {
  e.waitUntil((async function () {
    var list = [], shown = [], cache;
    try { cache = await caches.open('goal-tracker-push'); var r = await cache.match('reminders.json'); if (r) list = await r.json(); var q = await cache.match('shown.json'); if (q) shown = await q.json(); } catch (err) {}
    var now = Date.now() / 1000;
    var due = list.filter(function (x) { return x.t <= now + 90 && x.t > now - 900 && shown.indexOf(x.tag) < 0; }).sort(function (a, b) { return a.t - b.t; })[0];
    if (due) { shown.push(due.tag); try { await cache.put('shown.json', new Response(JSON.stringify(shown.slice(-200)))); } catch (err) {} }
    await self.registration.showNotification(due ? due.label : 'Goal Tracker', { body: due ? (due.body || 'Open the app') : 'Open the app to check in.', icon: 'icons/icon-192.png', tag: due ? due.tag : 'push-generic' });
  })());
});
