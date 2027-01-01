/*
 * Goal Tracker push server: a Cloudflare Worker that wakes your phone for reminders while the app is closed.
 * Paste this whole file into the Worker's code editor (see the steps in the app, Settings > Closed-app reminders).
 * There are no secrets in this file. The secret lives in the Worker's own settings (APP_SECRET).
 *
 * What this server stores (in one Cloudflare KV key called "state"), and nothing more:
 *   - for each of your devices: the address the phone's push service gave it, and a list of reminder TIMES (numbers).
 * It never sees reminder text, goals, grades or any of your data. The reminder wording stays on your device;
 * the push is an empty "wake up" and your device decides what to show.
 * It also keeps a VAPID signing key it generated itself (key "vapid"), which proves to Apple/Google the pushes are yours.
 *
 * Every request must carry your APP_SECRET, and browsers are only allowed to call it from your GitHub Pages site.
 *
 * Needs: a KV binding named KV, a secret named APP_SECRET, and a Cron Trigger "* * * * *".
 */
const ALLOW_ORIGIN = 'https://jessechapall-dotcom.github.io';
const PUSH_HOSTS = [/(^|\.)push\.apple\.com$/, /^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];
const MAX_DEVICES = 5, MAX_TIMES = 150, HORIZON = 8 * 86400, STALE = 15 * 60;

const enc = new TextEncoder();
function b64u(buf) {
  const b = typeof buf === 'string' ? enc.encode(buf) : new Uint8Array(buf);
  let s = ''; for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function cors(extra) {
  return Object.assign({ 'Access-Control-Allow-Origin': ALLOW_ORIGIN, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Vary': 'Origin' }, extra || {});
}
function reply(obj, status) { return new Response(JSON.stringify(obj), { status: status || 200, headers: cors({ 'Content-Type': 'application/json' }) }); }

// constant-time comparison so the secret can't be guessed by timing
async function same(a, b) {
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const A = new Uint8Array(x), B = new Uint8Array(y); let d = 0; for (let i = 0; i < A.length; i++) d |= A[i] ^ B[i]; return d === 0;
}

let vapidCache;
async function getVapid(env) {
  if (vapidCache) return vapidCache;
  let v = await env.KV.get('vapid', 'json');
  if (!v) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
    v = { priv: await crypto.subtle.exportKey('jwk', kp.privateKey), pub: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)) };
    await env.KV.put('vapid', JSON.stringify(v));
  }
  return (vapidCache = v);
}
async function vapidAuth(env, endpoint, self) {
  const v = await getVapid(env);
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const body = b64u(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: self }));
  const key = await crypto.subtle.importKey('jwk', v.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + body));
  return 'vapid t=' + head + '.' + body + '.' + b64u(sig) + ', k=' + v.pub;
}
async function ping(env, endpoint, self) {   // an empty push: "wake up"; the device decides what to show
  return fetch(endpoint, { method: 'POST', headers: { 'Authorization': await vapidAuth(env, endpoint, self), 'TTL': '1800', 'Urgency': 'high', 'Content-Length': '0' } });
}
async function load(env) { return (await env.KV.get('state', 'json')) || { devices: {} }; }
const allowedEndpoint = u => { try { const x = new URL(u); return x.protocol === 'https:' && u.length < 1000 && PUSH_HOSTS.some(r => r.test(x.hostname)); } catch (e) { return false; } };

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors() });
    const url = new URL(req.url), origin = req.headers.get('Origin');
    if (origin && origin !== ALLOW_ORIGIN) return reply({ error: 'not allowed' }, 403);
    if (url.pathname === '/' ) return new Response('Goal Tracker push server. Nothing to see here.', { headers: cors() });
    const given = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
    if (!env.APP_SECRET || !(await same(given, env.APP_SECRET))) return reply({ error: 'wrong secret' }, 401);
    const self = url.origin;

    if (url.pathname === '/key' && req.method === 'GET') return reply({ key: (await getVapid(env)).pub });
    if (req.method !== 'POST') return reply({ error: 'not found' }, 404);
    const raw = await req.text(); if (raw.length > 20000) return reply({ error: 'too big' }, 413);
    let b; try { b = JSON.parse(raw); } catch (e) { return reply({ error: 'bad json' }, 400); }
    if (typeof b.id !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(b.id)) return reply({ error: 'bad id' }, 400);
    const st = await load(env), now = Math.floor(Date.now() / 1000);
    if (st.self !== self) { st.self = self; }

    if (url.pathname === '/register') {
      if (!allowedEndpoint(b.endpoint)) return reply({ error: 'bad endpoint' }, 400);
      const times = (Array.isArray(b.times) ? b.times : []).filter(t => Number.isFinite(t) && t > now - STALE && t < now + HORIZON).map(Math.floor).sort((x, y) => x - y).slice(0, MAX_TIMES);
      st.devices[b.id] = { endpoint: b.endpoint, times: times, at: now };
      const ids = Object.keys(st.devices);
      if (ids.length > MAX_DEVICES) ids.sort((x, y) => st.devices[x].at - st.devices[y].at).slice(0, ids.length - MAX_DEVICES).forEach(k => delete st.devices[k]);
      await env.KV.put('state', JSON.stringify(st));
      return reply({ ok: true, stored: times.length });
    }
    if (url.pathname === '/unregister') { delete st.devices[b.id]; await env.KV.put('state', JSON.stringify(st)); return reply({ ok: true }); }
    if (url.pathname === '/test') {
      const d = st.devices[b.id]; if (!d) return reply({ error: 'register first' }, 404);
      const r = await ping(env, d.endpoint, self); return reply({ ok: r.ok, status: r.status }, r.ok ? 200 : 502);
    }
    return reply({ error: 'not found' }, 404);
  },

  // runs every minute
  async scheduled(event, env) {
    const st = await load(env), now = Math.floor(Date.now() / 1000); let dirty = false, jobs = []; const sub = st.self || 'https://example.com';
    for (const id of Object.keys(st.devices)) {
      const d = st.devices[id], due = d.times.filter(t => t <= now);
      if (!due.length) continue;
      d.times = d.times.filter(t => t > now); dirty = true;
      for (const t of due) {
        if (now - t > STALE) continue;   // missed by a lot (server was down): skip, don't buzz late
        jobs.push(ping(env, d.endpoint, sub).then(r => {
          if (r.status === 404 || r.status === 410) { delete st.devices[id]; }
          else if (!r.ok && r.status >= 500 && now - t < 600) { d.times.push(t); }
        }).catch(() => { if (now - t < 600) d.times.push(t); }));
      }
    }
    await Promise.all(jobs);
    if (dirty) await env.KV.put('state', JSON.stringify(st));
  }
};
