/* phone.js - imports what the iPhone shortcut copied (Screen Time minutes per app, optional health numbers).
 *
 * Clipboard format, one item per line:
 *   2026-12-31            optional date; yesterday when missing
 *   Messages|14.9         app name | minutes ("1h 4m", "0:14:52" and "Messages (14m)" also work)
 *   App|296 min|TikTok    extra fields are used as the name when iOS only says "App"
 *   steps=8123            optional: steps, sleep (minutes), restinghr
 *
 * Saved to days[date].imported = { phone:{app:min}, web:{site:min}, steps, sleepMin, restingHr, at }.
 * Automatic route: the shortcut uploads the same text to phone/<yyyy-MM-dd-HHmmss>.txt in the private repo set up
 * under Private sync, and fetchNew() reads any newer files when the app opens. Those files are NOT encrypted.
 * settings.phoneSeen holds the last file name handled; it lives in the app data so a Pull keeps the two in step.
 * A new import replaces only the parts it contains, and never touches anything typed in the app.
 */
(function () {
  var St = Store, U = UI, h = U.h;
  var HEALTH = { steps: 'steps', sleep: 'sleepMin', restinghr: 'restingHr' };
  var DAY = 24 * 60, UNKNOWN = 'Unknown app';
  // iOS lists some of its own screens as apps. These are dropped; the call screen counts as Phone.
  var SYSTEM = /^(User Authentication|ServicesPaymentAngel|BusinessActionSheet|ScreenTimeUnlock|[A-Z]\w*(UI|UIService|ViewService))$/;
  var RENAME = { InCallService: 'Phone' };
  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

  // Returns minutes, or null when the text is not a duration. A bare number is minutes.
  function minutes(text) {
    var t = String(text).replace(/[\u200e\u200f\u202f\u00a0]/g, ' ').trim().toLowerCase(), m;
    if (/^\d+([.,]\d+)?$/.test(t)) return +t.replace(',', '.');
    if ((m = /^(\d+):(\d\d):(\d\d)$/.exec(t))) return +m[1] * 60 + +m[2] + m[3] / 60;
    if ((m = /^(\d+):(\d\d)$/.exec(t))) return +m[1] + m[2] / 60; // M:SS
    var re = /(\d+(?:[.,]\d+)?)\s*(hours?|hrs?|hr|h|minutes?|mins?|min|m|seconds?|secs?|sec|s)\b\.?,?\s*(?:and\s+)?/g, sum = 0, hit = false;
    var rest = t.replace(re, function (_, n, u) {
      hit = true; n = +n.replace(',', '.'); sum += u[0] === 'h' ? n * 60 : u[0] === 'm' ? n : n / 60; return '';
    });
    return hit && !rest.trim() ? sum : null;
  }

  // iOS sometimes names an app just "App". Use the first extra field that says more.
  function betterName(extra) {
    for (var i = 0; i < extra.length; i++) {
      var t = extra[i].replace(/\s*\([^()]*\)$/, '').trim();
      if (t && t !== 'App' && minutes(t) === null) return t;
    }
    return UNKNOWN;
  }

  function parse(text, today) {
    var out = { date: '', phone: {}, web: {}, health: {}, skipped: [] };
    String(text || '').split(/\r?\n/).forEach(function (raw) {
      var line = raw.replace(/[\u200e\u200f]/g, '').trim(), m, name, min;
      if (!line) return;
      if ((m = /^(?:date\s*[:=|]\s*)?(\d{4}-\d\d-\d\d)$/i.exec(line))) {
        if (out.date && out.date !== m[1]) throw new Error('That text covers more than one day. Copy one day at a time.');
        out.date = m[1]; return;
      }
      if ((m = /^(\w+)\s*=\s*(\d+(?:\.\d+)?)$/.exec(line)) && HEALTH[m[1].toLowerCase()]) { out.health[HEALTH[m[1].toLowerCase()]] = +m[2]; return; }
      var parts = line.split('|').map(function (x) { return x.trim(); });
      if (parts.length > 1) { name = parts[0]; min = minutes(parts[1]); if (!name || name === 'App') name = betterName(parts.slice(2)); }
      else if ((m = /^(.*\S)\s*\(([^()]+)\)$/.exec(line))) { name = m[1].trim(); min = minutes(m[2]); if (name === 'App') name = UNKNOWN; }
      if (!name || min === null || min === undefined) { out.skipped.push(line); return; }
      if (SYSTEM.test(name)) return;
      if (has(RENAME, name)) name = RENAME[name];
      // A name like com.company.app is an app iOS could not name, not a website.
      var site = /^https?:\/\//i.test(name) || (/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(name) && !/^(com|net|org|io|co|app|me|us|tv|dev)\./.test(name));
      var box = site ? out.web : out.phone, key = site ? name.replace(/^https?:\/\//i, '').replace(/\/$/, '') : name;
      if (key === UNKNOWN) { for (var n = 2; has(box, key); n++) key = UNKNOWN + ' ' + n; } // different apps, so never add them together
      box[key] = (Object.prototype.hasOwnProperty.call(box, key) ? box[key] : 0) + min;
    });
    var hasPhone = Object.keys(out.phone).length + Object.keys(out.web).length > 0;
    if (!hasPhone && !Object.keys(out.health).length) throw new Error('No app times found in that text. Run the shortcut first, then paste.');
    if (total(out.phone) > DAY) throw new Error('Those times add up to more than 24 hours, so the shortcut is probably not sending minutes.');
    out.assumedDate = !out.date;
    if (!out.date) out.date = St.dateKey(St.addDays(today || new Date(), -1));
    if (St.dateKey(St.parseKey(out.date)) !== out.date) throw new Error('The date in that text is not a real date.');
    if (out.date > St.dateKey(today || new Date())) throw new Error('The date in that text is in the future.');
    return out;
  }

  function total(box) { return Object.keys(box || {}).reduce(function (a, k) { return a + box[k]; }, 0); }
  function rounded(box) { var o = {}; Object.keys(box).forEach(function (k) { o[k] = Math.round(box[k] * 10) / 10; }); return o; }
  function fmt(min) { min = Math.round(min); return min >= 60 ? Math.floor(min / 60) + 'h ' + (min % 60) + 'm' : min + 'm'; }

  function rename(box, old) {
    var name = (prompt('Which app was this? Settings > Screen Time shows its name.') || '').trim();
    if (!name || name === old) return;
    box[name] = Math.round(((has(box, name) ? box[name] : 0) + box[old]) * 10) / 10;
    delete box[old]; St.save(); U.rerender();
  }

  function save(p) {
    var d = St.day(p.date), im = d.imported || (d.imported = {});
    if (Object.keys(p.phone).length + Object.keys(p.web).length) { im.phone = rounded(p.phone); im.web = rounded(p.web); }
    Object.keys(p.health).forEach(function (k) { im[k] = p.health[k]; });
    im.at = new Date().toISOString();
    St.save();
  }

  // ---- automatic import from the private repo ----
  var busy = null, lastTry = 0, note = '';
  function get(path, raw) {
    var c = Sync.cfg();
    return fetch('https://api.github.com/repos/' + c.repo + '/contents/' + path, { cache: 'no-store',
      headers: { 'Authorization': 'Bearer ' + c.token, 'Accept': raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' } });
  }
  // Resolves to the number of files saved. Files are handled oldest first; a network failure leaves the rest for next time.
  function fetchNew(force) {
    var c = Sync.cfg();
    if (!c.repo || !c.token) return Promise.resolve(0);
    if (busy) return busy;
    if (!force && Date.now() - lastTry < 10 * 60000) return Promise.resolve(0);
    lastTry = Date.now();
    var count = 0;
    busy = get('phone').then(function (r) {
      if (r.status === 404) { note = 'Nothing uploaded by the shortcut yet.'; return []; }
      if (!r.ok) throw new Error('GitHub answered ' + r.status + '. Check the repo and token under Private sync.');
      return r.json();
    }).then(function (list) {
      var seen = St.state.settings.phoneSeen || '';
      var names = list.map(function (f) { return f.name; }).filter(function (n) { return /^\d{4}-\d\d-\d\d-\d{6}\.txt$/.test(n) && n > seen; }).sort();
      if (list.length) note = '';
      return names.reduce(function (chain, n) {
        return chain.then(function () { return get('phone/' + n, true); }).then(function (r) {
          if (!r.ok) throw new Error('Could not read ' + n + ' (' + r.status + ').');
          return r.text();
        }).then(function (text) {
          try { save(parse(text, uploadedOn(n))); count++; note = ''; } catch (e) { note = 'Could not use ' + n + ': ' + e.message; }
          St.state.settings.phoneSeen = n; St.save();
        });
      }, Promise.resolve());
    }).catch(function (e) { note = e.message === 'Failed to fetch' || e.message === 'Load failed' ? 'Offline, so no new phone times yet.' : e.message; })
      .then(function () { busy = null; return count; });
    return busy;
  }
  // A file with no date line means the day before it was uploaded, not the day before it is read.
  function uploadedOn(name) { return St.parseKey(name.slice(0, 10)); }
  function auto() { fetchNew().then(function (n) { if (n && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) U.rerender(); }); }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) auto(); });
  window.addEventListener('load', auto);

  function card() {
    var state = St.state, keys = Object.keys(state.days).filter(function (k) { var i = state.days[k].imported; return i && i.phone; }).sort();
    var c = U.card([h('h2', { text: 'Phone time' })]), last = keys[keys.length - 1];
    if (last) {
      var ph = state.days[last].imported.phone;
      c.appendChild(h('div', { class: 'bignum' }, [h('b', { text: fmt(total(ph)) }), h('span', { text: ' on ' + last })]));
      Object.keys(ph).sort(function (a, b) { return ph[b] - ph[a]; }).slice(0, 5).forEach(function (a) {
        var left = a.indexOf(UNKNOWN) === 0 ? h('button', { class: 'small', text: a + ', tap to name', onclick: function () { rename(ph, a); } }) : h('span', { text: a });
        c.appendChild(h('div', { class: 'between' }, [left, h('span', { class: 'muted', text: fmt(ph[a]) })]));
      });
      if (keys.length > 1) c.appendChild(U.lineChart(keys.slice(-28).map(function (k) {
        return { x: St.parseKey(k).getTime(), y: +(total(state.days[k].imported.phone) / 60).toFixed(2) }; }), {}));
    } else c.appendChild(h('p', { class: 'muted', text: 'Your iPhone shortcut can send this by itself once Private sync is set up in Settings. You can also run the shortcut and tap Paste.' }));

    var ta = h('textarea', { placeholder: 'Or paste the text here', 'aria-label': 'Phone time text' }), manual = h('div', { hidden: true });
    function take(text) {
      try {
        var p = parse(text); save(p);
        U.rerender();
        U.toast('Saved for ' + p.date + (p.assumedDate ? ' (no date in the text, so yesterday)' : '') + (p.skipped.length ? '. Could not read ' + p.skipped.length + ' line' + (p.skipped.length > 1 ? 's' : '') + ', such as "' + p.skipped[0].slice(0, 40) + '"' : ''));
      } catch (e) { manual.hidden = false; U.toast(e.message); }
    }
    manual.appendChild(ta);
    manual.appendChild(h('button', { text: 'Save this text', onclick: function () { take(ta.value); } }));
    if (note) c.appendChild(h('p', { class: 'muted', text: note }));
    var cf = Sync.cfg();
    if (cf.repo && cf.token) c.appendChild(h('button', { class: 'primary', style: 'margin-right:8px', text: 'Check for new', onclick: function () {
      fetchNew(true).then(function (n) { U.rerender(); U.toast(n ? 'Added ' + n + ' new upload' + (n > 1 ? 's' : '') : note || 'Nothing new.'); });
    } }));
    c.appendChild(h('button', { class: cf.repo && cf.token ? '' : 'primary', text: 'Paste from shortcut', onclick: function () {
      if (!navigator.clipboard || !navigator.clipboard.readText) { manual.hidden = false; return; }
      navigator.clipboard.readText().then(take, function () { manual.hidden = false; U.toast('Could not read the clipboard. Paste into the box instead.'); });
    } }));
    c.appendChild(manual);
    return c;
  }
  window.Phone = { parse: parse, minutes: minutes, save: save, card: card, fetchNew: fetchNew };
})();
