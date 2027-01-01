/*
 * store.js - localStorage persistence, date helpers, JSON export/import.
 * Data never leaves the device.
 */
(function () {
  var S = Schema;
  var state = load();

  function load() {
    try {
      var raw = localStorage.getItem(S.STORAGE_KEY);
      if (raw) return normalize(JSON.parse(raw));
    } catch (e) { console.warn('Could not read saved data', e); }
    return S.emptyState();
  }

  // Fill in any missing keys so older/partial data still works.
  function normalize(data) {
    var base = S.emptyState();
    data = data && typeof data === 'object' ? data : {};
    Object.keys(base).forEach(function (k) {
      if (data[k] === undefined || data[k] === null) data[k] = base[k];
    });
    ['season', 'goal', 'settings', 'training', 'gpa', 'japanese', 'reminderRules'].forEach(function (k) {
      data[k] = Object.assign({}, base[k], data[k]);
    });
    ['habits', 'schedule', 'funThings', 'newThings', 'sleepPlan', 'courses', 'tasks', 'cuts', 'checkpoints', 'reminders', 'skillTests'].forEach(function (k) {
      if (!Array.isArray(data[k])) data[k] = [];
    });
    data.habits = data.habits.slice(0, S.MAX_HABITS);
    if (!Array.isArray(data.goal.targets)) data.goal.targets = [];
    if (!data.settings.startedOn) data.settings.startedOn = dateKey();
    data.adapt = Object.assign({}, base.adapt, data.adapt || {});
    data.adapt.towns = Object.assign({}, base.adapt.towns, data.adapt.towns || {});
    ['places', 'askPlace', 'activities'].forEach(function (k) { if (!Array.isArray(data.adapt[k])) data.adapt[k] = []; });
    if (!data.adapt.placeOverride) data.adapt.placeOverride = {};
    data.version = 2;
    return data;
  }

  function save() {
    state.updatedAt = new Date().toISOString();
    try { localStorage.setItem(S.STORAGE_KEY, JSON.stringify(state)); }
    catch (e) { console.warn('Could not save', e); }
    if (window.Store && Store.afterSave) Store.afterSave();
  }

  function uid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); }

  // ---- date helpers (local time, not UTC) ----
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function dateKey(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function addDays(d, n) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); return x; }
  function parseKey(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function monthKey(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
  // ISO week key, e.g. 2027-W01
  function weekKey(d) {
    d = d || new Date();
    var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    var day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    var yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    var wk = Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
    return t.getUTCFullYear() + '-W' + pad(wk);
  }

  function day(key) {
    key = key || dateKey();
    if (!state.days[key]) state.days[key] = { things: [], habits: {}, goodMoment: '' };
    return state.days[key];
  }

  // ---- "never miss two days in a row" ----
  // A habit is flagged when yesterday has no check-in for it and it existed yesterday.
  function habitMissedYesterday(h) {
    var y = addDays(new Date(), -1);
    var yk = dateKey(y);
    if (h.createdAt && h.createdAt > yk) return false; // created today or later
    var rec = state.days[yk];
    return !(rec && rec.habits && rec.habits[h.id]);
  }

  // ---- export / import ----
  function exportJSON() { return JSON.stringify(state, null, 2); }
  function importJSON(text) {
    var parsed = JSON.parse(text); // throws on bad JSON
    if (!parsed || typeof parsed !== 'object' || !parsed.version) throw new Error('Not a Goal Tracker backup file');
    state = normalize(parsed);
    save();
  }
  // "Update plan": add new plan items without touching anything the user logged or edited.
  // Reference sections (places, rules, class dates, activities) are plan-owned and are refreshed by id.
  // Other list sections only get NEW ids; existing items (and their ticks and edits) are never changed.
  // Never touched: days, weights, skillTests, reviews, settings, towns, place overrides.
  function mergePlan(upd) {
    var sum = { added: 0, updated: 0, kept: 0 }, a = state.adapt;
    if (!upd || typeof upd !== 'object') throw new Error('Not a plan update file');
    try { localStorage.setItem(S.STORAGE_KEY + '.backup', JSON.stringify({ at: new Date().toISOString(), data: state })); } catch (e) {}
    ['places', 'askPlace', 'rules', 'classDates'].forEach(function (k) { if (upd[k] !== undefined) { a[k] = upd[k]; sum.updated++; } });
    (upd.activities || []).forEach(function (x) {
      var i = -1; a.activities.forEach(function (y, n) { if (y.id === x.id) i = n; });
      if (i >= 0) { a.activities[i] = x; sum.updated++; } else { a.activities.push(x); sum.added++; }
    });
    ['schedule', 'reminders', 'tasks', 'cuts', 'checkpoints', 'courses'].forEach(function (k) {
      (upd[k] || []).forEach(function (x) {
        if (x && x.id && !state[k].some(function (y) { return y.id === x.id; })) { state[k].push(x); sum.added++; } else sum.kept++;
      });
    });
    // revise: [{ section, id, set:{field:new}, was:{field:old} }] changes a field only if it still holds the plan's old
    // value, so anything you edited yourself stays as you wrote it.
    (upd.revise || []).forEach(function (r) {
      var item = (state[r.section] || []).filter(function (y) { return y.id === r.id; })[0];
      if (!item) { sum.kept++; return; }
      Object.keys(r.set || {}).forEach(function (f) {
        if (r.was && item[f] === r.was[f]) { item[f] = r.set[f]; sum.updated++; } else sum.kept++;
      });
    });
    save(); return sum;
  }
  // Replace the contents of the SAME state object (other code holds a reference to it). Used by sync. Does not trigger sync.
  function replaceState(next) {
    var n = normalize(JSON.parse(JSON.stringify(next)));
    Object.keys(state).forEach(function (k) { delete state[k]; });
    Object.assign(state, n);
    try { localStorage.setItem(S.STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }
  function reset() { state = S.emptyState(); save(); }

  window.Store = {
    normalize: normalize,
    get state() { return state; },
    save: save, uid: uid, day: day,
    dateKey: dateKey, addDays: addDays, parseKey: parseKey, monthKey: monthKey, weekKey: weekKey,
    habitMissedYesterday: habitMissedYesterday,
    exportJSON: exportJSON, importJSON: importJSON, mergePlan: mergePlan, replaceState: replaceState, reset: reset
  };
})();
