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
    data.version = 2;
    return data;
  }

  function save() {
    state.updatedAt = new Date().toISOString();
    try { localStorage.setItem(S.STORAGE_KEY, JSON.stringify(state)); }
    catch (e) { console.warn('Could not save', e); }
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
  function reset() { state = S.emptyState(); save(); }

  window.Store = {
    normalize: normalize,
    get state() { return state; },
    save: save, uid: uid, day: day,
    dateKey: dateKey, addDays: addDays, parseKey: parseKey, monthKey: monthKey, weekKey: weekKey,
    habitMissedYesterday: habitMissedYesterday,
    exportJSON: exportJSON, importJSON: importJSON, reset: reset
  };
})();
