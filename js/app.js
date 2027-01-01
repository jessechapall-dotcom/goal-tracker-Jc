/*
 * app.js - UI for all five tabs. Vanilla JS, no framework.
 * Rule of thumb: text inputs save on "change"/"input" WITHOUT re-rendering (keeps keyboard focus);
 * buttons that change structure (add/remove/toggle) save and then re-render.
 */
(function () {
  var S = Schema, St = Store, state = St.state;
  var view = document.getElementById('view');
  var currentTab = 'today';

  // ---------- tiny DOM helper ----------
  function h(tag, props, children) {
    var el = document.createElement(tag);
    props = props || {};
    Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v; // always textContent: never inject user text as HTML
      else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), v);
      else if (v !== false && v !== null && v !== undefined) el.setAttribute(k, v === true ? '' : v);
    });
    (children || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 3200);
  }
  function persist() { St.save(); }

  // A labelled text/date/time input bound to obj[key].
  function field(label, obj, key, type, ph) {
    var input = h('input', { type: type || 'text', value: obj[key] || '', placeholder: ph || '' });
    input.addEventListener('input', function () { obj[key] = input.value; persist(); });
    return h('div', {}, [h('label', { text: label }), input]);
  }
  function area(label, obj, key, ph) {
    var ta = h('textarea', { placeholder: ph || '' });
    ta.value = obj[key] || '';
    ta.addEventListener('input', function () { obj[key] = ta.value; persist(); });
    return h('div', {}, [h('label', { text: label }), ta]);
  }
  function card(children, cls) { return h('div', { class: 'card ' + (cls || '') }, children); }

  // ---------- look (theme + accent), stored in settings ----------
  function applyLook() {
    var r = document.documentElement, st = state.settings;
    r.setAttribute('data-theme', st.theme || 'auto'); r.setAttribute('data-accent', st.accent || 'seal');
  }
  applyLook();

  // Big date + a ring showing how far through the season you are (empty ring until season dates are set).
  function todayHero() {
    var now = new Date(), s = state.season, a = s.start && St.parseKey(s.start), b = s.end && St.parseKey(s.end);
    var has = a && b && b > a, pct = has ? Math.max(0, Math.min(1, (now - a) / (b - a))) : 0, C = 2 * Math.PI * 40;
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    [['track', 0], ['arc', C * (1 - pct)]].forEach(function (x) {
      var c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      c.setAttribute('class', x[0]); c.setAttribute('cx', 50); c.setAttribute('cy', 50); c.setAttribute('r', 40);
      c.setAttribute('fill', 'none'); c.setAttribute('stroke-width', 9); c.setAttribute('stroke-linecap', 'round');
      c.setAttribute('stroke-dasharray', C); c.setAttribute('stroke-dashoffset', x[1]); svg.appendChild(c);
    });
    var mid = has ? [h('b', { text: Math.max(1, Math.ceil((now - a) / 86400000) + 1) + '' }), h('span', { text: 'of ' + Math.round((b - a) / 86400000) })]
                  : [h('b', { text: '-' }), h('span', { text: 'season' })];
    return h('div', { class: 'hero' }, [
      h('div', {}, [h('p', { class: 'eyebrow', text: now.toLocaleDateString(undefined, { weekday: 'long' }) }),
        h('div', { class: 'date-num', text: now.getDate() + '' }),
        h('div', { class: 'date-sub', text: now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) })]),
      h('div', { class: 'ring', title: 'Season progress' }, [svg, h('div', { class: 'mid' }, mid)])
    ]);
  }

  // ---------- TODAY ----------
  function renderToday() {
    var today = St.dateKey(), d = St.day(today), out = [];
    out.push(todayHero());
    // Main goal reminder
    if (state.goal.title) out.push(card([h('p', { class: 'eyebrow', text: 'Main goal' }), h('h2', { text: state.goal.title })], 'goal-banner'));

    // Gentle nudge for habits missed yesterday (no streak counters anywhere)
    var missed = state.habits.filter(St.habitMissedYesterday);
    if (missed.length) {
      out.push(card([
        h('h2', { text: 'A gentle nudge' }),
        h('p', { text: 'Yesterday slipped by for: ' + missed.map(function (x) { return x.name || 'a habit'; }).join(', ') + '. No big deal. Today just do it, even the bad-day version counts. Aim for never two days in a row.' })
      ], 'warn'));
    }

    // 1 to 3 things for the day
    var things = h('div');
    d.things.forEach(function (t) {
      var cb = h('input', { type: 'checkbox' }); cb.checked = !!t.done;
      cb.addEventListener('change', function () { t.done = cb.checked; persist(); renderTab(); });
      var del = h('button', { class: 'small danger', 'aria-label': 'Remove', text: 'Remove', onclick: function () {
        d.things = d.things.filter(function (x) { return x !== t; }); persist(); renderTab(); } });
      things.appendChild(h('div', { class: 'row' }, [
        h('label', { class: 'check grow', style: 'margin:0;color:inherit;font-size:inherit' }, [cb, h('span', { class: t.done ? 'done-text' : '', text: t.text })]), del]));
    });
    var thingsCard = card([h('h2', { text: 'Your 1 to 3 things' }), things]);
    if (d.things.length < S.MAX_DAY_THINGS) {
      var inp = h('input', { type: 'text', placeholder: d.things.length ? 'Another thing (optional)' : 'What matters today?' });
      var add = function () {
        var v = inp.value.trim(); if (!v) return;
        d.things.push({ id: St.uid(), text: v, done: false }); persist(); renderTab();
      };
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') add(); });
      thingsCard.appendChild(h('div', { class: 'row' }, [inp, h('button', { class: 'primary', text: 'Add', onclick: add })]));
    } else {
      thingsCard.appendChild(h('p', { class: 'muted', text: 'Three is plenty. Finish these first.' }));
    }
    out.push(thingsCard);

    // Habit check-in: normal or bad-day version
    var hc = card([h('h2', { text: 'Habit check-in' })]);
    if (!state.habits.length) hc.appendChild(h('p', { class: 'placeholder', text: 'No habits yet. Add up to 3 on the Goals tab.' }));
    state.habits.forEach(function (hb) {
      var cur = d.habits[hb.id];
      function mark(v) { if (d.habits[hb.id] === v) delete d.habits[hb.id]; else d.habits[hb.id] = v; persist(); renderTab(); }
      hc.appendChild(h('div', { class: 'habit' }, [
        h('strong', { text: hb.name || '(unnamed habit)' }),
        h('div', { class: 'habit-btns' }, [
          h('button', { class: cur === 'normal' ? 'on' : '', text: 'Normal: ' + (hb.normal || '...'), onclick: function () { mark('normal'); } }),
          h('button', { class: cur === 'badDay' ? 'on' : '', text: 'Bad day: ' + (hb.badDay || '...'), onclick: function () { mark('badDay'); } })
        ])
      ]));
    });
    out.push(hc);

    // Evening: one good moment
    var ev = card([h('h2', { text: 'Evening: one good moment' }), h('p', { class: 'muted', text: 'What is one good moment from today?' })]);
    var ta = h('textarea', { placeholder: 'A small moment is fine.' }); ta.value = d.goodMoment || '';
    ta.addEventListener('input', function () { d.goodMoment = ta.value; persist(); });
    ev.appendChild(ta);
    out.push(ev);

    return out;
  }

  // ---------- GOALS ----------
  function renderGoals() {
    var out = [h('p', { class: 'eyebrow', text: 'Your season' }), h('h1', { text: 'Goals' })], g = state.goal, s = state.season;

    // Season + 6-month progress bar
    var sc = card([h('h2', { text: 'Season' }),
      h('p', { class: 'muted', text: 'Set start and end dates (about six months). Left empty until you choose.' }),
      field('Start', s, 'start', 'date'), field('End', s, 'end', 'date')]);
    var pbox = h('div', { style: 'margin-top:12px' });
    function drawProgress() {
      pbox.textContent = '';
      var a = s.start && St.parseKey(s.start), b = s.end && St.parseKey(s.end);
      if (!a || !b || b <= a) { pbox.appendChild(h('p', { class: 'placeholder', text: 'Progress bar appears once start and end dates are set.' })); return; }
      var pct = Math.max(0, Math.min(100, (Date.now() - a) / (b - a) * 100));
      var left = Math.max(0, Math.ceil((b - Date.now()) / 86400000));
      pbox.appendChild(h('div', { class: 'bar', role: 'progressbar', 'aria-valuenow': Math.round(pct), 'aria-valuemin': 0, 'aria-valuemax': 100 }, [h('i', { style: 'width:' + pct + '%' })]));
      pbox.appendChild(h('p', { class: 'muted', text: Math.round(pct) + '% of the season, ' + left + ' days left' }));
    }
    sc.querySelectorAll('input').forEach(function (i) { i.addEventListener('input', drawProgress); });
    drawProgress(); sc.appendChild(pbox); out.push(sc);

    // Main goal with flexible deadline
    out.push(card([h('h2', { text: 'Main goal' }),
      field('Goal', g, 'title', 'text', 'Not set yet'),
      area('Why it matters', g, 'why'),
      h('p', { class: 'muted', style: 'margin-top:12px', text: 'Flexible deadline: a target, with an easier soft date and a stretch date.' }),
      field('Soft date (easier)', g, 'softDate', 'date'),
      field('Target date', g, 'targetDate', 'date'),
      field('Stretch date', g, 'stretchDate', 'date'),
      field('Sub goal', g, 'subGoal', 'text', 'Optional smaller step')]));

    // Habits (max 3)
    var hc = card([h('h2', { text: 'Habits (max ' + S.MAX_HABITS + ')' }),
      h('p', { class: 'muted', text: 'Each has a normal version and a smaller bad-day version.' })]);
    state.habits.forEach(function (hb) {
      hc.appendChild(h('div', { style: 'border-top:1px solid var(--line);padding-top:8px;margin-top:8px' }, [
        field('Habit', hb, 'name', 'text', 'Name'),
        field('Normal version', hb, 'normal', 'text', 'e.g. the full version'),
        field('Bad day version (smaller)', hb, 'badDay', 'text', 'e.g. the tiny version'),
        h('button', { class: 'small danger', style: 'margin-top:8px', text: 'Remove habit', onclick: function () {
          if (!confirm('Remove this habit? Past check-ins stay in your data.')) return;
          state.habits = state.habits.filter(function (x) { return x !== hb; }); persist(); renderTab(); } })
      ]));
    });
    hc.appendChild(h('button', { class: 'primary', style: 'margin-top:12px', text: 'Add habit', onclick: function () {
      if (state.habits.length >= S.MAX_HABITS) {
        toast('Three habits is the limit. Fewer habits means they actually stick. Remove one to add another.'); return; }
      state.habits.push({ id: St.uid(), name: '', normal: '', badDay: '', createdAt: St.dateKey() });
      persist(); renderTab();
    } }));
    if (state.habits.length >= S.MAX_HABITS) hc.appendChild(h('p', { class: 'muted', style: 'margin-top:8px', text: 'You have 3 habits, which is the cap. That is on purpose: keep it small.' }));
    out.push(hc);
    return out;
  }

  // ---------- SCHEDULE ----------
  function renderSchedule() {
    var out = [h('h1', { text: 'Schedule' })];
    var c = card([h('p', { class: 'muted', text: 'Simple time blocks for your day. The reminder time is saved here; see Settings for what reminders can and cannot do yet.' })]);
    state.schedule.sort(function (a, b) { return (a.time || '99') < (b.time || '99') ? -1 : 1; });
    if (!state.schedule.length) c.appendChild(h('p', { class: 'placeholder', text: 'No blocks yet.' }));
    state.schedule.forEach(function (b) {
      var time = h('input', { type: 'time', class: 'time', value: b.time || '', 'aria-label': 'Start time' });
      time.addEventListener('change', function () { b.time = time.value; persist(); renderTab(); });
      var label = h('input', { type: 'text', value: b.label || '', placeholder: 'What happens here' });
      label.addEventListener('input', function () { b.label = label.value; persist(); });
      var rem = h('input', { type: 'time', class: 'time', value: b.reminder || '', 'aria-label': 'Reminder time' });
      rem.addEventListener('change', function () { b.reminder = rem.value; persist(); });
      c.appendChild(h('div', { style: 'border-top:1px solid var(--line);padding-top:8px;margin-top:8px' }, [
        h('div', { class: 'row' }, [time, label]),
        h('div', { class: 'row' }, [h('span', { class: 'muted', text: 'Reminder' }), rem, h('span', { class: 'grow' }),
          h('button', { class: 'small danger', text: 'Remove', onclick: function () {
            state.schedule = state.schedule.filter(function (x) { return x !== b; }); persist(); renderTab(); } })])
      ]));
    });
    c.appendChild(h('button', { class: 'primary', style: 'margin-top:12px', text: 'Add time block', onclick: function () {
      state.schedule.push({ id: St.uid(), time: '', label: '', reminder: '' }); persist(); renderTab(); } }));
    out.push(c);
    return out;
  }

  // ---------- REVIEW (weekly + monthly) ----------
  function renderReview() {
    var out = [h('h1', { text: 'Review' })], wk = St.weekKey(), mo = St.monthKey();

    var rv = state.reviews[wk] || (state.reviews[wk] = { answers: {} });
    var rc = card([h('h2', { text: 'Weekly review (15 minutes)' }), h('p', { class: 'muted', text: 'Week ' + wk + '. Set a timer and answer briefly.' })]);
    S.REVIEW_PROMPTS.forEach(function (q, i) {
      var ta = h('textarea'); ta.value = rv.answers[i] || '';
      ta.addEventListener('input', function () { rv.answers[i] = ta.value; persist(); });
      rc.appendChild(h('label', { text: q })); rc.appendChild(ta);
    });
    out.push(rc);

    out.push(listCard('One fun thing this week', 'Plan something just for enjoyment.', state.funThings, 'week', wk, 'Fun thing'));
    out.push(listCard('One new thing this month', 'Try something you have not done before.', state.newThings, 'month', mo, 'New thing'));
    return out;
  }
  // Generic card for "fun thing per week" / "new thing per month" lists.
  function listCard(title, sub, list, periodKey, period, ph) {
    var c = card([h('h2', { text: title }), h('p', { class: 'muted', text: sub })]);
    var mine = list.filter(function (x) { return x[periodKey] === period; });
    mine.forEach(function (it) {
      var cb = h('input', { type: 'checkbox' }); cb.checked = !!it.done;
      cb.addEventListener('change', function () { it.done = cb.checked; persist(); renderTab(); });
      c.appendChild(h('div', { class: 'row' }, [
        h('label', { class: 'check grow', style: 'margin:0;color:inherit;font-size:inherit' }, [cb, h('span', { class: it.done ? 'done-text' : '', text: it.text })]),
        h('button', { class: 'small danger', text: 'Remove', onclick: function () {
          var i = list.indexOf(it); if (i >= 0) list.splice(i, 1); persist(); renderTab(); } })]));
    });
    var inp = h('input', { type: 'text', placeholder: ph });
    var add = function () {
      var v = inp.value.trim(); if (!v) return;
      var o = { id: St.uid(), text: v, done: false }; o[periodKey] = period; list.push(o); persist(); renderTab();
    };
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') add(); });
    c.appendChild(h('div', { class: 'row' }, [inp, h('button', { class: 'primary', text: 'Add', onclick: add })]));
    return c;
  }

  // ---------- SETTINGS ----------
  function renderSettings() {
    var out = [h('h1', { text: 'Settings' })];

    // Look: theme and accent colour (changes apply instantly and are saved on this device)
    var lc = card([h('h2', { text: 'Look' }), h('label', { text: 'Theme' })]);
    var seg = h('div', { class: 'seg' });
    [['auto', 'Auto'], ['paper', 'Paper'], ['ink', 'Ink']].forEach(function (t) {
      seg.appendChild(h('button', { class: (state.settings.theme || 'auto') === t[0] ? 'on' : '', text: t[1], onclick: function () {
        state.settings.theme = t[0]; persist(); applyLook(); renderTab(); } }));
    });
    lc.appendChild(seg); lc.appendChild(h('label', { text: 'Accent' }));
    var sw = h('div', { class: 'swatches' });
    [['seal', '#d23a25'], ['indigo', '#3b4fc4'], ['jade', '#2f8f6b'], ['gold', '#c79a2a']].forEach(function (c) {
      sw.appendChild(h('button', { class: (state.settings.accent || 'seal') === c[0] ? 'on' : '', 'aria-label': c[0], style: 'background:' + c[1], onclick: function () {
        state.settings.accent = c[0]; persist(); applyLook(); renderTab(); } }));
    });
    lc.appendChild(sw); out.push(lc);

    // Reminders. Be honest about limits.
    var supported = 'Notification' in window;
    var perm = supported ? Notification.permission : 'unsupported';
    var standalone = window.navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
    var rc = card([h('h2', { text: 'Reminders' }),
      h('p', { text: 'Be aware of what works today: this app can show a local notification while it is open or recently open. Scheduled reminders while the app is closed are NOT working yet. They need a push server that has not been built.' }),
      h('p', { class: 'muted', text: 'On iPhone, web notifications only work once the app is added to the Home Screen (iOS 16.4 or later). Open it from the Home Screen icon, then allow notifications below.' }),
      h('p', { class: 'muted', text: 'Status: notifications ' + perm + (standalone ? ', running from Home Screen.' : ', running in a normal browser tab (on iPhone, add to Home Screen first).') })]);
    rc.appendChild(h('button', { class: 'primary', style: 'margin-right:8px;margin-bottom:8px', text: 'Allow notifications', disabled: !supported, onclick: function () {
      Notification.requestPermission().then(function (p) { state.settings.remindersAsked = true; persist(); toast('Permission: ' + p); renderTab(); }); } }));
    rc.appendChild(h('button', { style: 'margin-bottom:8px', text: 'Send test notification', disabled: !supported, onclick: testNotification }));
    out.push(rc);

    // Private sync between devices (encrypted on the device; see js/sync.js)
    var sc = card([h('h2', { text: 'Private sync' }),
      h('p', { class: 'muted', text: 'Your data is encrypted on this device with a passphrase only you know, then stored in a private GitHub repo you own. Nobody else can read it, not even GitHub. Use the same repo, token and passphrase on each device.' })]);
    var sy = Sync.cfg();
    var repoIn = h('input', { type: 'text', value: sy.repo || '', placeholder: 'yourname/your-private-repo', autocapitalize: 'none', autocorrect: 'off' });
    var tokIn = h('input', { type: 'password', value: sy.token || '', placeholder: 'Fine-grained token (that repo only)', autocomplete: 'off' });
    var passIn = h('input', { type: 'password', placeholder: 'Passphrase (not saved, type it each time)', autocomplete: 'off' });
    function saveCfg() { var c = Sync.cfg(); c.repo = repoIn.value.trim(); c.token = tokIn.value.trim(); Sync.setCfg(c); }
    repoIn.addEventListener('input', saveCfg); tokIn.addEventListener('input', saveCfg);
    function needPass() { if (passIn.value.length < 8) { toast('Use a passphrase of at least 8 characters.'); return false; } return true; }
    sc.appendChild(h('label', { text: 'Private repo' })); sc.appendChild(repoIn);
    sc.appendChild(h('label', { text: 'Access token' })); sc.appendChild(tokIn);
    sc.appendChild(h('label', { text: 'Passphrase' })); sc.appendChild(passIn);
    sc.appendChild(h('div', { class: 'row', style: 'margin-top:12px' }, [
      h('button', { class: 'primary grow', text: 'Push this device', onclick: function () {
        if (!needPass()) return; saveCfg(); toast('Encrypting and saving...');
        Sync.push(St.exportJSON(), passIn.value).then(function () { toast('Saved. Other devices can pull now.'); renderTab(); })
          .catch(function (e) { toast(e.message); }); } }),
      h('button', { class: 'grow', text: 'Pull to this device', onclick: function () {
        if (!needPass()) return; saveCfg();
        Sync.pull(passIn.value).then(function (text) {
          if (!confirm('Replace everything on this device with the synced copy?')) return;
          St.importJSON(text); state = St.state; applyLook(); toast('Pulled'); renderTab();
        }).catch(function (e) { toast(e.message); }); } })]));
    sc.appendChild(h('p', { class: 'muted', text: sy.lastSync ? 'Last sync on this device: ' + new Date(sy.lastSync).toLocaleString() : 'Not synced yet.' }));
    out.push(sc);

    // Backup
    var bc = card([h('h2', { text: 'Backup' }), h('p', { class: 'muted', text: 'Your data is stored only on this device. Export a JSON file now and then, and use import to move to another device.' })]);
    bc.appendChild(h('button', { class: 'primary', style: 'margin-right:8px;margin-bottom:8px', text: 'Export JSON', onclick: exportFile }));
    var file = h('input', { type: 'file', accept: 'application/json,.json', style: 'display:none' });
    file.addEventListener('change', function () {
      var f = file.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          if (!confirm('Import replaces everything currently in the app. Continue?')) return;
          St.importJSON(r.result); state = St.state; applyLook(); toast('Imported'); renderTab();
        } catch (e) { toast('Import failed: ' + e.message); }
      };
      r.readAsText(f); file.value = '';
    });
    bc.appendChild(h('button', { style: 'margin-bottom:8px', text: 'Import JSON', onclick: function () { file.click(); } }));
    bc.appendChild(file);
    out.push(bc);

    out.push(card([h('h2', { text: 'Erase everything' }),
      h('button', { class: 'danger', text: 'Erase all data on this device', onclick: function () {
        if (confirm('Erase all goals, habits and history on this device? Export first if unsure.')) { St.reset(); state = St.state; applyLook(); toast('Erased'); renderTab(); } } })]));

    out.push(card([h('h2', { text: 'About' }), h('p', { class: 'muted', text: 'Goal Tracker skeleton v1. Works offline. No accounts, no tracking.' })]));
    return out;
  }

  function exportFile() {
    var blob = new Blob([St.exportJSON()], { type: 'application/json' });
    var a = h('a', { href: URL.createObjectURL(blob), download: 'goal-tracker-backup-' + St.dateKey() + '.json' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  // Local notification through the service worker (required on iOS; works only with permission).
  function testNotification() {
    if (Notification.permission !== 'granted') { toast('Allow notifications first.'); return; }
    if (!('serviceWorker' in navigator)) { toast('Service worker not available.'); return; }
    navigator.serviceWorker.ready.then(function (reg) {
      return reg.showNotification('Goal Tracker', { body: 'Test notification. It works while the app is open.', icon: 'icons/icon-192.png', tag: 'test' });
    }).catch(function (e) { toast('Could not show: ' + e.message); });
  }

  // ---------- routing ----------
  var renderers = { today: renderToday, goals: renderGoals, schedule: renderSchedule, review: renderReview, settings: renderSettings };
  function renderTab() {
    var sy = window.scrollY;
    view.textContent = '';
    renderers[currentTab]().forEach(function (n) { view.appendChild(n); });
    document.querySelectorAll('#tabbar button').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === currentTab); });
    window.scrollTo(0, sy);
  }
  document.querySelectorAll('#tabbar button').forEach(function (b) {
    b.addEventListener('click', function () { currentTab = b.dataset.tab; renderTab(); window.scrollTo(0, 0); });
  });
  // Re-render Today when the app returns to the foreground (new day, etc.)
  document.addEventListener('visibilitychange', function () { if (!document.hidden && currentTab === 'today') renderTab(); });

  renderTab();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn('SW registration failed', e); });
    });
  }
})();
