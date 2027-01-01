/*
 * adapt.js - suggestions that adapt to place, date and weather.
 * Data (activities, place calendar, rules) is loaded from the user's private plan file, not shipped in this code.
 * Weather: Open-Meteo (https://open-meteo.com, CC BY 4.0, no key). Only coordinates rounded to 0.1 degree are sent.
 * Without weather it falls back to month and place and prefers indoor options.
 */
(function () {
  var St = Store, U = UI, h = U.h, WX_KEY = 'goalTracker.wx';
  var FORECAST = 'https://api.open-meteo.com/v1/forecast', GEO = 'https://geocoding-api.open-meteo.com/v1/search';
  function inRange(k, a, b) { return k >= a && k <= b; }

  // ---- calendar ----
  function placeFor(state, key) {
    var ov = state.adapt.placeOverride[key]; if (ov) return { place: ov, manual: true };
    var hit = null; state.adapt.places.forEach(function (p) { if (inRange(key, p.from, p.to)) hit = p; });
    var ask = state.adapt.askPlace.some(function (p) { return inRange(key, p.from, p.to); });
    return { place: hit ? hit.place : 'home', confirm: !!(hit && hit.confirm), ask: ask, known: !!hit };
  }
  function classDay(state, key) {
    var c = state.adapt.classDates; if (!c) return true;
    if (!inRange(key, c.from, c.to)) return false;
    return !(c.skip || []).some(function (r) { return inRange(key, r[0], r[1]); });
  }

  // ---- weather ----
  function cacheAll() { try { return JSON.parse(localStorage.getItem(WX_KEY)) || {}; } catch (e) { return {}; } }
  function town(state, place) { var t = state.adapt.towns[place]; return t && t.lat !== '' && t.lon !== '' ? t : null; }
  function wxFor(state, place) { var c = cacheAll()[place]; return c && c.data ? c : null; }
  function loadWeather(state, place, done) {
    var t = town(state, place); if (!t) { done && done(null); return; }
    var c = wxFor(state, place);
    if (c && Date.now() - c.at < 30 * 60000 && c.lat === t.lat && c.lon === t.lon) { done && done(c); return; }
    var url = FORECAST + '?latitude=' + (+t.lat).toFixed(1) + '&longitude=' + (+t.lon).toFixed(1) +
      '&hourly=apparent_temperature,precipitation_probability,weather_code&daily=sunrise,sunset&temperature_unit=fahrenheit&timezone=auto&forecast_days=7';
    fetch(url).then(function (r) { if (!r.ok) throw new Error('weather ' + r.status); return r.json(); }).then(function (j) {
      var all = cacheAll(); all[place] = { at: Date.now(), lat: t.lat, lon: t.lon, data: j };
      try { localStorage.setItem(WX_KEY, JSON.stringify(all)); } catch (e) {}
      done && done(all[place]);
    }).catch(function () { done && done(c || null); });   // offline: use the old forecast if there is one
  }
  function at(wx, key, time) {
    if (!wx || !wx.data || !wx.data.hourly) return null;
    var hr = (time || '12:00').slice(0, 2), i = wx.data.hourly.time.indexOf(key + 'T' + hr + ':00');
    if (i < 0) return null;
    var d = wx.data, di = d.daily.time.indexOf(key);
    return { feels: d.hourly.apparent_temperature[i], rain: d.hourly.precipitation_probability[i], code: d.hourly.weather_code[i],
      sunrise: di >= 0 ? d.daily.sunrise[di].slice(11, 16) : null, sunset: di >= 0 ? d.daily.sunset[di].slice(11, 16) : null };
  }
  function kindOfWeather(code) {
    if ([56, 57, 66, 67].indexOf(code) >= 0) return 'icy';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snowy';
    if (code >= 95) return 'stormy';
    return '';
  }
  function describe(w) { return w ? 'Feels ' + Math.round(w.feels) + '°F, ' + (w.rain == null ? '?' : w.rain) + '% chance of rain' + (kindOfWeather(w.code) ? ', ' + kindOfWeather(w.code) : '') : ''; }

  // Why can't this outdoor activity happen now? '' means it fits.
  function outdoorProblem(a, w, time, rules) {
    var ii = rules.indoorIf || {};
    if (!w) return '';
    var kw = kindOfWeather(w.code);
    if (kw === 'icy' || kw === 'snowy') return 'Too ' + kw + ' today';
    if (kw === 'stormy') return 'Storms today';
    if (w.feels < Math.max(a.feelsMin || -99, ii.feelsBelowF || -99)) return 'Too cold today';
    if (w.feels > Math.min(a.feelsMax || 999, ii.feelsAboveF || 999)) return 'Too hot today';
    if (a.needsDry && w.rain >= (ii.rainChanceAtLeast || 60)) return 'Rain is likely today';
    if (a.needsDaylight && w.sunrise && (time < w.sunrise || time > addMin(w.sunset, -30))) return 'Not enough daylight then';
    return '';
  }
  function addMin(t, m) { var x = (+t.slice(0, 2)) * 60 + (+t.slice(3, 5)) + m; return ('0' + Math.floor(x / 60)).slice(-2) + ':' + ('0' + x % 60).slice(-2); }

  function lastUsed(state, id) {
    var ks = Object.keys(state.days).sort().reverse();
    for (var i = 0; i < ks.length; i++) { var p = state.days[ks[i]].picks; if (p && Object.keys(p).some(function (k) { return p[k] === id; })) return ks[i]; }
    return '';
  }
  // Pick up to n activities of a kind for a date/slot. Returns { list, note }.
  function pick(state, kind, key, time, wx, n) {
    var pl = placeFor(state, key).place, month = +key.slice(5, 7), dow = St.parseKey(key).getDay(), rules = state.adapt.rules || {};
    var cands = state.adapt.activities.filter(function (a) {
      return a.kind === kind && (a.place || []).indexOf(pl) >= 0 && (a.months || []).indexOf(month) >= 0 && (!a.days || a.days.indexOf(dow) >= 0);
    });
    var w = wx ? at(wx, key, time) : null, ok = [], swapped = [];
    cands.forEach(function (a) {
      if (a.setting === 'out') { var prob = outdoorProblem(a, w, time, rules); if (prob) { swapped.push(prob); return; } }
      ok.push(a);
    });
    ok.sort(function (a, b) {
      var oa = a.setting === 'out' ? 0 : 1, ob = b.setting === 'out' ? 0 : 1;
      if (!w) { oa = 1 - oa; ob = 1 - ob; }            // no weather: prefer indoor
      if (oa !== ob) return oa - ob;
      var la = lastUsed(state, a.id), lb = lastUsed(state, b.id);
      return la < lb ? -1 : (la > lb ? 1 : 0);          // longest ago first
    });
    var list = ok.slice(0, n || 1), note = '';
    if (list.length && swapped.length && list[0].setting !== 'out') note = swapped[0] + ', so ' + list[0].name.charAt(0).toLowerCase() + list[0].name.slice(1) + ' instead.';
    else if (!w && list.length && cands.some(function (a) { return a.setting === 'out'; }) && list[0].setting !== 'out') note = 'No weather yet, so an indoor option first.';
    return { list: list, note: note };
  }

  // ---- UI: the "Where and weather" card plus ideas that fit today ----
  function slotTime(state, key, kind) {
    var d = St.parseKey(key).getDay(), t = state.schedule.filter(function (s) { return +s.dow === d && s.type === 'train'; })[0];
    return kind === 'train' && t ? t.start : { daylight: '12:00', light: '14:00', train: '13:15', fun: '16:00', 'new': '14:00' }[kind];
  }
  function card(state, key, rerender) {
    var pf = placeFor(state, key), place = pf.place, t = town(state, place), wx = wxFor(state, place);
    var c = U.card([h('h2', { text: 'Where and weather' })]);
    var seg = h('div', { class: 'seg' });
    [['home', 'Home'], ['school', 'School']].forEach(function (p) {
      seg.appendChild(h('button', { class: place === p[0] ? 'on' : '', text: p[1], onclick: function () { state.adapt.placeOverride[key] = p[0]; Store.save(); rerender(); } }));
    });
    c.appendChild(seg);
    if (pf.ask && !pf.manual) c.appendChild(h('p', { class: 'hint', text: 'Where are you this week? Tap Home or School.' }));
    else if (pf.confirm && !pf.manual) c.appendChild(h('p', { class: 'muted', text: 'Date assumed from your plan. Tap to change if it is different.' }));
    if (!t) {
      c.appendChild(h('p', { class: 'muted', text: 'Add the town for ' + place + ' to get weather. Only the town name and coordinates rounded to about 7 miles go to the weather service, nothing else.' }));
      var inp = h('input', { type: 'text', placeholder: 'Town name, e.g. a city' }), res = h('div');
      c.appendChild(h('div', { class: 'row', style: 'margin-top:8px' }, [inp, h('button', { class: 'primary', text: 'Find', onclick: function () {
        if (!inp.value.trim()) return; res.textContent = 'Searching...';
        fetch(GEO + '?count=4&language=en&format=json&name=' + encodeURIComponent(inp.value.trim())).then(function (r) { return r.json(); }).then(function (j) {
          res.textContent = ''; (j.results || []).forEach(function (r) {
            var label = r.name + (r.admin1 ? ', ' + r.admin1 : '') + (r.country_code ? ' (' + r.country_code + ')' : '');
            res.appendChild(h('button', { class: 'chip', text: label, onclick: function () {
              state.adapt.towns[place] = { name: label, lat: +r.latitude.toFixed(1), lon: +r.longitude.toFixed(1) }; Store.save(); rerender(); } }));
          });
          if (!(j.results || []).length) res.textContent = 'No match. Try a nearby bigger town.';
        }).catch(function () { res.textContent = 'Could not search (offline?).'; }); } })]));
      c.appendChild(res);
    } else {
      c.appendChild(h('p', { class: 'muted', text: t.name + (t.name ? '. ' : '') }));
      var w = wx ? at(wx, key, '12:00') : null;
      c.appendChild(w || wx ? h('p', { text: w ? describe(w) + ' around noon.' : 'No forecast for today.' }) : h('div', { class: 'skel-group', 'aria-label': 'Loading weather', role: 'status' }, [h('div', { class: 'skel', style: 'width:70%' }), h('div', { class: 'skel', style: 'width:45%' })]));
      c.appendChild(h('button', { class: 'small danger', text: 'Change town', onclick: function () { state.adapt.towns[place] = { name: '', lat: '', lon: '' }; Store.save(); rerender(); } }));
      c.appendChild(h('p', { class: 'muted', style: 'font-size:12px', text: 'Weather data by ' }));
      c.lastChild.appendChild(h('a', { href: 'https://open-meteo.com/', target: '_blank', rel: 'noopener', text: 'Open-Meteo.com' }));
    }
    return c;
  }
  // One line per kind that fits today; tap to record it as done-today's choice (helps rotate suggestions).
  function ideas(state, key, rerender) {
    var d = St.day(key), dow = St.parseKey(key).getDay(), wx = wxFor(state, placeFor(state, key).place), rows = [];
    var kinds = [['daylight', 'Outside, 10 minutes'], ['light', dow === 6 ? 'Light day' : null], ['train', 'Where to train'], ['fun', (dow === 5 || dow === 6) ? 'Fun this weekend' : null], ['new', (dow === 6) ? 'Something new' : null]];
    if (!state.adapt.activities.length) return null;
    var c = U.card([h('h2', { text: 'Ideas that fit today' })]), any = false;
    kinds.forEach(function (k) {
      if (!k[1]) return;
      if (k[0] === 'train') { var ses = Logic.sessionFor(state, key); if (!ses.exercises.length) return; }
      var r = pick(state, k[0], key, slotTime(state, key, k[0]), wx, 1); if (!r.list.length) return;
      any = true; var a = r.list[0], done = d.picks && d.picks[k[0]] === a.id;
      c.appendChild(h('div', { class: 'between', style: 'margin-top:8px' }, [h('div', {}, [h('span', { class: 'muted', text: k[1] + ': ' }), h('strong', { text: a.name })]),
        h('button', { class: 'small' + (done ? ' on' : ''), text: done ? 'Chosen' : 'Use', onclick: function () { d.picks = d.picks || {}; d.picks[k[0]] = a.id; Store.save(); rerender(); } })]));
      if (r.note) c.appendChild(h('p', { class: 'hint', text: r.note }));
      if (a.note) c.appendChild(h('p', { class: 'muted', text: a.note }));
    });
    return any ? c : null;
  }
  window.Adapt = { kind: kindOfWeather, describe: describe, town: town, placeFor: placeFor, classDay: classDay, loadWeather: loadWeather, pick: pick, at: at, outdoorProblem: outdoorProblem, card: card, ideas: ideas, wxFor: wxFor };
})();
