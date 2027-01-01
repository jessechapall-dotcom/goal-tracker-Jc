/*
 * sync.js - automatic private sync between your devices.
 * The app code is public, your DATA never is. Data is encrypted ON THE DEVICE (AES-GCM, key from a passphrase via
 * PBKDF2) and only the ciphertext is stored in a PRIVATE GitHub repo (data.enc.json), using a fine-grained token
 * limited to that one repo. Set up once per device: repo, token and passphrase are remembered on that device
 * (the data itself already sits unencrypted in this device's own storage, so this adds no new exposure there).
 *
 * How two devices stay safe: every sync does a THREE-WAY MERGE against the copy this device last synced.
 *  - changed on one device only: taken
 *  - new items (workouts, tasks, days...) on both: both kept
 *  - same item changed differently on both: the newer device's value wins and the overlap is reported, never silent
 * Nothing is ever replaced wholesale, so one device cannot wipe another's logged data.
 */
(function () {
  var CFG_KEY = 'goalTracker.sync';          // repo, token, passphrase, status. Separate from app data so exports never include it
  var BASE_KEY = 'goalTracker.sync.base';    // the merged copy as of this device's last successful sync
  var FILE = 'data.enc.json';
  var enc = new TextEncoder(), dec = new TextDecoder();

  function cfg() { try { return JSON.parse(localStorage.getItem(CFG_KEY)) || {}; } catch (e) { return {}; } }
  function setCfg(c) { localStorage.setItem(CFG_KEY, JSON.stringify(c)); }
  function patchCfg(p) { var c = cfg(); Object.keys(p).forEach(function (k) { c[k] = p[k]; }); setCfg(c); }

  function b64(buf) { var s = '', b = new Uint8Array(buf); for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); }
  function unb64(str) { var s = atob(str), b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
  function key(pass, salt) {
    return crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: 250000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }
  function encrypt(text, pass) {
    var salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    return key(pass, salt).then(function (k) { return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, enc.encode(text)); })
      .then(function (ct) { return JSON.stringify({ v: 1, salt: b64(salt), iv: b64(iv), ct: b64(ct) }); });
  }
  function decrypt(json, pass) {
    var o = JSON.parse(json);
    return key(pass, unb64(o.salt)).then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, k, unb64(o.ct)); })
      .then(function (pt) { return dec.decode(pt); })
      .catch(function () { throw new Error('Wrong passphrase, or the synced data is damaged'); });
  }

  // ---- GitHub contents API ----
  var lastEtag = null;    // ETag of the remote file as of our last full read; lets polling use cheap "not modified" answers
  function api(method, body, etag) {
    var c = cfg();
    return fetch('https://api.github.com/repos/' + c.repo + '/contents/' + FILE, {
      method: method, cache: 'no-store',
      headers: Object.assign({ 'Authorization': 'Bearer ' + c.token, 'Accept': 'application/vnd.github+json', 'Content-Type': 'application/json' }, etag ? { 'If-None-Match': etag } : {}),
      body: body ? JSON.stringify(body) : undefined
    });
  }
  function httpError(r, what) {
    var e = new Error(r.status === 401 || r.status === 403 ? 'GitHub refused the token (it needs Contents read and write on that repo)'
      : r.status === 404 ? 'Repo not found (check the name and the token\'s access)' : what + ' failed (' + r.status + ')');
    e.status = r.status; return e;
  }

  // ---- three-way merge ----
  function canon(x) {
    if (Array.isArray(x)) return '[' + x.map(canon).join(',') + ']';
    if (x && typeof x === 'object') return '{' + Object.keys(x).sort().map(function (k) { return JSON.stringify(k) + ':' + canon(x[k]); }).join(',') + '}';
    return JSON.stringify(x === undefined ? null : x);
  }
  function eq(a, b) { return a === b || (a !== undefined && b !== undefined && canon(a) === canon(b)); }
  function isObj(x) { return x && typeof x === 'object' && !Array.isArray(x); }
  function idList(a) { return Array.isArray(a) && a.every(function (x) { return isObj(x) && x.id !== undefined; }); }
  function merge(path, b, l, r, ctx) {
    if (eq(l, r)) return l;
    if (eq(l, b)) return r;
    if (eq(r, b)) return l;
    if (isObj(l) && isObj(r)) {
      var bb = isObj(b) ? b : {}, out = {}, keys = {};
      Object.keys(l).concat(Object.keys(r)).forEach(function (k) { keys[k] = 1; });
      Object.keys(keys).forEach(function (k) { var v = merge(path + '/' + k, bb[k], l[k], r[k], ctx); if (v !== undefined) out[k] = v; });
      return out;
    }
    if (idList(l) && idList(r)) {
      var bm = {}, lm = {}, rm = {}, order = [];
      (Array.isArray(b) && idList(b) ? b : []).forEach(function (x) { bm[x.id] = x; });
      l.forEach(function (x) { lm[x.id] = x; order.push(x.id); });
      r.forEach(function (x) { rm[x.id] = x; if (!(x.id in lm)) order.push(x.id); });
      var res = [];
      order.forEach(function (id) { var v = merge(path + '#' + id, bm[id], lm[id], rm[id], ctx); if (v !== undefined) res.push(v); });
      return res;
    }
    // Real overlap: the same value changed differently on both devices.
    if (l === undefined) return r;   // deleted on one side but edited on the other: keep the edit
    if (r === undefined) return l;
    ctx.conflicts.push(path);
    return ctx.localNewer ? l : r;
  }
  function strip(o) { var c = JSON.parse(JSON.stringify(o)); delete c.updatedAt; return c; }
  // For "did anything change?" checks only: screens create blank day records just by being viewed; those are not edits.
  function emptyDay(d) {
    var w = d.workout;
    return !(d.things && d.things.length) && !Object.keys(d.habits || {}).length && !d.goodMoment && !d.wake && !d.bed && !d.recap && !d.jpMinutes &&
      !Object.keys(d.picks || {}).length && !Object.keys(d.miss || {}).length && !d.imported && (!w || (!w.done && !w.feel && !Object.keys(w.ex || {}).length));
  }
  function cmp(o) { var c = strip(o); Object.keys(c.days || {}).forEach(function (k) { if (emptyDay(c.days[k])) delete c.days[k]; }); return c; }

  // ---- sync engine ----
  var running = false, again = false, timer = null, listeners = [];
  function notify(changed) { listeners.forEach(function (f) { try { f(changed); } catch (e) {} }); }

  function once(opts, attempt) {
    var c = cfg(), sha = null, remote = null, quick = false, etagNow = null;
    // Polling shortcut: if nothing changed here since the last sync, ask GitHub "has it changed?" (a 304 is nearly free).
    var baseNow; try { baseNow = JSON.parse(localStorage.getItem(BASE_KEY)); } catch (e) { baseNow = null; }
    var tryQuick = !opts.connecting && lastEtag && baseNow && eq(cmp(Store.state), cmp(baseNow));
    return api('GET', null, tryQuick ? lastEtag : null).then(function (r) {
      if (r.status === 304) { quick = true; return null; }
      if (r.status === 404) return null;
      if (!r.ok) throw httpError(r, 'Reading');
      etagNow = r.headers.get('etag');
      return r.json();
    }).then(function (j) {
      if (quick) return null;
      if (!j) return null;
      sha = j.sha;
      return decrypt(atob(j.content.replace(/\n/g, '')), c.pass).then(function (t) { remote = JSON.parse(t); });
    }).then(function () {
      if (quick) return { merged: null, changed: false, conflicts: [], quick: true };
      if (remote === null && opts.connecting && opts.confirm !== c.pass) { var e = new Error('NEW_REPO'); e.code = 'NEW_REPO'; throw e; }
      // Everything below until replaceState is synchronous, so edits made while we waited on the network are included.
      var local = JSON.parse(JSON.stringify(Store.state)), changed = false, conflicts = [];
      var base; try { base = JSON.parse(localStorage.getItem(BASE_KEY)); } catch (e) { base = null; }
      base = base || Schema.emptyState();
      var merged;
      if (remote === null) merged = local;
      else {
        var ctx = { conflicts: conflicts, localNewer: (local.updatedAt || '') >= (remote.updatedAt || '') };
        merged = merge('', strip(base), strip(local), strip(Store.normalize(remote)), ctx);
        merged.updatedAt = new Date().toISOString();
        if (!eq(cmp(merged), cmp(local))) { Store.replaceState(merged); changed = true; }
      }
      var needPush = remote === null || !eq(cmp(merged), cmp(Store.normalize(remote)));
      if (!needPush) { lastEtag = etagNow; return { merged: merged, changed: changed, conflicts: conflicts }; }
      return encrypt(JSON.stringify(merged), c.pass).then(function (text) {
        var body = { message: 'sync', content: btoa(text) }; if (sha) body.sha = sha;
        return api('PUT', body);
      }).then(function (r) {
        if ((r.status === 409 || r.status === 422) && attempt < 3) return { retry: true };   // the other device wrote in between: merge again
        if (!r.ok) throw httpError(r, 'Saving');
        lastEtag = null;   // our own write changed it: do a full read next time
        return { merged: merged, changed: changed, conflicts: conflicts };
      });
    }).then(function (res) {
      if (res.retry) return once(opts, attempt + 1);
      if (!res.quick) localStorage.setItem(BASE_KEY, JSON.stringify(res.merged));
      return res;
    });
  }

  // Run one sync now. Resolves to { changed, conflicts } or rejects with an Error.
  function run(opts) {
    opts = opts || {};
    var c = cfg();
    if (!c.repo || !c.token || !c.pass) return Promise.reject(new Error('Not set up on this device'));
    if (running) { again = true; return Promise.resolve({ changed: false, skipped: true }); }
    running = true;
    var hadError = !!c.lastError;
    return once(opts, 0).then(function (res) {
      running = false;
      patchCfg({ connected: true, lastSync: new Date().toISOString(), lastError: '', lastConflicts: res.quick ? (cfg().lastConflicts || []) : (res.conflicts.length ? res.conflicts.slice(0, 6) : []) });
      if (res.changed || hadError || opts.connecting || opts.manual) notify(res.changed);
      if (again) { again = false; schedule(1500); }
      return res;
    }).catch(function (e) {
      running = false; again = false;
      if (e.code !== 'NEW_REPO') patchCfg({ lastError: e.message || String(e) });
      notify(false); throw e;
    });
  }
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(function () { if (cfg().connected) run().catch(function () {}); }, ms == null ? 2000 : ms); }

  function connect(repo, token, pass, repeat) {
    setCfg({ repo: repo.trim(), token: token.trim(), pass: pass, connected: false });
    return run({ connecting: true, confirm: repeat }).catch(function (e) { if (e.code !== 'NEW_REPO') patchCfg({ pass: cfg().connected ? cfg().pass : '' }); throw e; });
  }
  function disconnect() { var c = cfg(); setCfg({ repo: c.repo || '' }); localStorage.removeItem(BASE_KEY); }

  // Sync when the app opens, when it comes back to the foreground, when the network returns, after edits, and every few minutes.
  function start() {
    Store.afterSave = function () { if (cfg().connected) schedule(); };
    document.addEventListener('visibilitychange', function () { if (!document.hidden && cfg().connected) run().catch(function () {}); });
    window.addEventListener('online', function () { if (cfg().connected) run().catch(function () {}); });
    // Live feel: while the app is open, check every 10 seconds (cheap "not modified" answers) so the other device's changes show up within seconds.
    setInterval(function () { if (!document.hidden && cfg().connected && navigator.onLine !== false) run().catch(function () {}); }, 10000);
    if (cfg().connected) run().catch(function () {});
  }

  window.Sync = { cfg: cfg, setCfg: setCfg, connect: connect, disconnect: disconnect, run: run, start: start, onChange: function (f) { listeners.push(f); },
    _merge: function (b, l, r, localNewer) { var ctx = { conflicts: [], localNewer: localNewer }; return { value: merge('', b, l, r, ctx), conflicts: ctx.conflicts }; } };
})();
