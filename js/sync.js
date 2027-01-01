/*
 * sync.js - optional private sync between Jesse's devices.
 * The app code is public, the DATA never is. Data is encrypted ON THE DEVICE (AES-GCM, key from a passphrase
 * via PBKDF2) and only the ciphertext is stored in a PRIVATE GitHub repo (file data.enc.json) using a
 * fine-grained token limited to that one repo. The passphrase is never stored or sent. Token stays on the device.
 * Conflict rule: explicit Push (this device wins) or Pull (other device wins). No silent merging.
 */
(function () {
  var CFG_KEY = 'goalTracker.sync';   // separate from app data, so exports/backups never include the token
  var FILE = 'data.enc.json';
  var enc = new TextEncoder(), dec = new TextDecoder();

  function cfg() { try { return JSON.parse(localStorage.getItem(CFG_KEY)) || {}; } catch (e) { return {}; } }
  function setCfg(c) { localStorage.setItem(CFG_KEY, JSON.stringify(c)); }

  function b64(buf) { var s = '', b = new Uint8Array(buf); for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); }
  function unb64(str) { var s = atob(str), b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }

  function key(pass, salt) {
    return crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: 250000, hash: 'SHA-256' }, base,
        { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }
  function encrypt(text, pass) {
    var salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    return key(pass, salt).then(function (k) { return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, enc.encode(text)); })
      .then(function (ct) { return JSON.stringify({ v: 1, salt: b64(salt), iv: b64(iv), ct: b64(ct) }); });
  }
  function decrypt(json, pass) {
    var o = JSON.parse(json), salt = unb64(o.salt), iv = unb64(o.iv);
    return key(pass, salt).then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, k, unb64(o.ct)); })
      .then(function (pt) { return dec.decode(pt); })
      .catch(function () { throw new Error('Wrong passphrase, or the data is damaged'); });
  }

  function api(method, body) {
    var c = cfg();
    if (!c.repo || !c.token) return Promise.reject(new Error('Add the private repo and token first'));
    return fetch('https://api.github.com/repos/' + c.repo + '/contents/' + FILE, {
      method: method,
      headers: { 'Authorization': 'Bearer ' + c.token, 'Accept': 'application/vnd.github+json', 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
  }
  function fail(r, what) {
    if (r.status === 401 || r.status === 403) throw new Error('GitHub refused the token (check it can read and write Contents on that repo)');
    if (r.status === 404) throw new Error('Repo or file not found (check the repo name)');
    throw new Error(what + ' failed (' + r.status + ')');
  }

  // Send this device's data (encrypted) to the private repo.
  function push(text, pass) {
    return Promise.all([encrypt(text, pass), api('GET')]).then(function (x) {
      var body = { message: 'sync', content: btoa(x[0]) };
      if (x[1].ok) return x[1].json().then(function (j) { body.sha = j.sha; return body; });
      if (x[1].status === 404) return body; // first push creates the file
      fail(x[1], 'Reading');
    }).then(function (body) { return api('PUT', body); })
      .then(function (r) { if (!r.ok) fail(r, 'Saving'); var c = cfg(); c.lastSync = new Date().toISOString(); setCfg(c); });
  }
  // Fetch and decrypt the data stored in the private repo. Resolves to JSON text.
  function pull(pass) {
    return api('GET').then(function (r) {
      if (r.status === 404) throw new Error('Nothing saved there yet. Push from your other device first.');
      if (!r.ok) fail(r, 'Reading');
      return r.json();
    }).then(function (j) { return decrypt(atob(j.content.replace(/\n/g, '')), pass); })
      .then(function (text) { var c = cfg(); c.lastSync = new Date().toISOString(); setCfg(c); return text; });
  }

  window.Sync = { cfg: cfg, setCfg: setCfg, push: push, pull: pull };
})();
