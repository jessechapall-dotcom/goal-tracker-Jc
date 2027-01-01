/* Closed-app reminders (web push). The server only gets: a push address for this device and a list of reminder TIMES.
   Wording stays here: the times' labels/bodies go into a local cache that the service worker reads when a wake-up arrives. */
var Push = (function () {
  var ID_KEY = 'goalTracker.pushId', HASH_KEY = 'goalTracker.pushHash', ON_KEY = 'goalTracker.pushOn', DAYS = 7;
  function cleanUrl(u) {   // accepts "name.workers.dev", "http://..." or "https://.../path" and returns "https://host"
    u = String(u || '').trim().replace(/^https?:\/\//i, '').replace(/[\/?#].*$/, '');
    return u ? 'https://' + u : '';
  }
  function conf() { var s = Store.state.settings; return s.push && s.push.url && s.push.secret ? { url: cleanUrl(s.push.url), secret: s.push.secret.trim() } : null; }
  function deviceId() { var v = localStorage.getItem(ID_KEY); if (!v) { v = randomSecret(16); localStorage.setItem(ID_KEY, v); } return v; }
  function randomSecret(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function supported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
  function enabled() { return localStorage.getItem(ON_KEY) === '1' && supported() && Notification.permission === 'granted'; }
  function call(path, method, body) {
    var c = conf(); if (!c) return Promise.reject(new Error('Add the worker address and secret first.'));
    return fetch(c.url + path, { method: method, headers: { 'Authorization': 'Bearer ' + c.secret, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      .catch(function () { throw new Error('Could not reach ' + c.url + '. Check the address (it should end in .workers.dev) and your connection.'); })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401) throw new Error('The secret does not match the one saved in Cloudflare (APP_SECRET).');
        if (r.status === 403) throw new Error('The worker refused this page. Open the app from your GitHub Pages address.');
        if (r.status === 404 && path === '/key') throw new Error('The worker answered but has no /key. Re-paste the worker code in Cloudflare and Deploy.');
        if (r.status >= 500) throw new Error('The worker failed (' + r.status + '). In Cloudflare, check the KV binding is named KV and the code is deployed.');
        if (!r.ok) throw new Error(j.error || 'Server said ' + r.status);
        return j; }); });
  }
  // The next DAYS days of reminders that are allowed (max per day, quiet hours and class time already applied by Logic)
  function upcoming() {
    var out = [], now = Date.now() / 1000, base = new Date();
    for (var i = 0; i < DAYS; i++) {
      var dt = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i), key = Store.dateKey(dt);
      Logic.remindersForDay(Store.state, key).forEach(function (r) {
        if (r.muted) return; var p = r.time.split(':'), t = Math.floor(new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), +p[0], +p[1]).getTime() / 1000);
        if (t > now - 60) out.push({ t: t, id: r.id, label: r.label, body: r.body || '', tag: 'rem-' + r.id + '-' + key });
      });
    }
    return out.sort(function (a, b) { return a.t - b.t; });
  }
  function writeCache(list) { return caches.open('goal-tracker-push').then(function (c) { return c.put('reminders.json', new Response(JSON.stringify(list))); }); }
  function getSub() { return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }); }
  function register(force) {
    var list = upcoming();
    return writeCache(list).then(getSub).then(function (sub) {
      if (!sub) return null;
      var times = list.map(function (x) { return x.t; }), hash = sub.endpoint.slice(-20) + ':' + times.join(',');
      if (!force && localStorage.getItem(HASH_KEY) === hash) return { ok: true, same: true };
      return call('/register', 'POST', { id: deviceId(), endpoint: sub.endpoint, times: times }).then(function (j) { localStorage.setItem(HASH_KEY, hash); return j; });
    });
  }
  function b64ToBytes(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); var r = atob(s + '==='.slice((s.length + 3) % 4)), a = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; }
  function enable() {
    if (!supported()) return Promise.reject(new Error('This browser cannot do closed-app reminders. On iPhone, add the app to the Home Screen first (iOS 16.4 or newer).'));
    return Notification.requestPermission().then(function (p) {
      if (p !== 'granted') throw new Error('Notifications are not allowed for this app. Allow them in the device settings.');
      return call('/key', 'GET');
    }).then(function (k) {
      return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription().then(function (s) { return s || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(k.key) }); }); });
    }).then(function () { localStorage.setItem(ON_KEY, '1'); return register(true); });
  }
  function disable() {
    localStorage.removeItem(ON_KEY); localStorage.removeItem(HASH_KEY);
    return getSub().then(function (s) { return (s ? s.unsubscribe() : null); }).then(function () { return conf() ? call('/unregister', 'POST', { id: deviceId() }).catch(function () {}) : null; });
  }
  function test() {
    var now = Math.floor(Date.now() / 1000), t = { t: now, id: 'test', label: 'Goal Tracker', body: 'Closed-app reminders work.', tag: 'test-' + now };
    return register(true).then(function () { return writeCache(upcoming().concat([t])); }).then(function () { return call('/test', 'POST', { id: deviceId() }); });
  }
  function refresh() { if (conf() && enabled()) register(false).catch(function () {}); }
  setInterval(function () { if (!document.hidden) refresh(); }, 60000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refresh(); });
  setTimeout(refresh, 4000);
  return { supported: supported, enabled: enabled, enable: enable, disable: disable, test: test, refresh: refresh, conf: conf, cleanUrl: cleanUrl, secret: function () { return randomSecret(24); } };
})();
