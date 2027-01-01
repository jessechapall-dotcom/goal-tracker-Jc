/*
 * app.js - Today, Settings and the tab router. Other screens live in train.js, progress.js and plan.js
 * and register themselves with UI.screens. Vanilla JS, no framework.
 * Rule of thumb: text inputs save on "input" WITHOUT re-rendering (keeps keyboard focus);
 * buttons that change structure save and then re-render.
 */
(function () {
  var S = Schema, St = Store, state = St.state, L = Logic, U = UI, h = U.h, toast = U.toast, persist = U.persist, card = U.card;
  var view = document.getElementById('view');
  var currentTab = 'today';
  var HUB = function () { return state.japanese && state.japanese.hubUrl; };

  // ---------- look (theme + accent), stored in settings ----------
  function applyLook() {
    var r = document.documentElement, st = state.settings;
    r.setAttribute('data-theme', st.theme || 'auto'); r.setAttribute('data-accent', st.accent || 'seal');
  }
  applyLook();

  // Big date + a ring for season progress. Before the season starts it counts down the prep days.
  function todayHero() {
    var now = new Date(), s = state.season, a = s.start && St.parseKey(s.start), b = s.end && St.parseKey(s.end);
    var has = a && b && b > a, prep = has && now < a, pct = has && !prep ? Math.max(0, Math.min(1, (now - a) / (b - a))) : 0, C = 2 * Math.PI * 40;
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    [['track', 0], ['arc', C * (1 - pct)]].forEach(function (x) {
      var c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      c.setAttribute('class', x[0]); c.setAttribute('cx', 50); c.setAttribute('cy', 50); c.setAttribute('r', 40);
      c.setAttribute('fill', 'none'); c.setAttribute('stroke-width', 9); c.setAttribute('stroke-linecap', 'round');
      c.setAttribute('stroke-dasharray', C); c.setAttribute('stroke-dashoffset', x[1]); svg.appendChild(c);
    });
    var mid = !has ? [h('b', { text: '-' }), h('span', { text: 'season' })]
      : prep ? [h('b', { text: Math.ceil((a - now) / 86400000) + '' }), h('span', { text: 'days to start' })]
      : [h('b', { text: Math.max(1, Math.ceil((now - a) / 86400000) + 1) + '' }), h('span', { text: 'of ' + Math.round((b - a) / 86400000) })];
    return h('div', { class: 'hero' }, [
      h('div', {}, [h('p', { class: 'eyebrow', text: now.toLocaleDateString(undefined, { weekday: 'long' }) }),
        h('div', { class: 'date-num', text: now.getDate() + '' }),
        h('div', { class: 'date-sub', text: now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) })]),
      h('div', { class: 'ring', title: 'Season progress' }, [svg, h('div', { class: 'mid' }, mid)])
    ]);
  }

  // Replies to "what got in the way?": tough on the excuse, never on the person, then a smaller step.
  var MISS = [
    ['Slept badly / tired', 'Fair. Sleep is the first fix, so protect tonight. Today, the bad-day version is enough.'],
    ['Phone pulled me in', 'That one is fixable: start the small version before you open the phone, and keep it charging across the room.'],
    ['School was heavy', 'School counts. But check: was it really no 10 minutes? The bad-day version takes about that.'],
    ['Forgot', 'A cue problem, not a you problem. Tie it to something you already do, and check the reminder time.'],
    ["Didn't feel like it", 'That one is a weak reason, and you know it. Nobody feels like it. Do the smallest version for five minutes, then decide.'],
    ['Sick or hurt', 'Rest counts. Use a free pass and get well.']
  ];

  // ---------- TODAY: a glanceable dashboard. Summary first, details open on demand ----------
  function cf(t) { if (!t) return ''; var p = t.split(':'), hr = +p[0], m = p[1]; return (hr % 12 || 12) + (m === '00' ? '' : ':' + m) + (hr < 12 ? 'a' : 'p'); }
  function dfmt(k) { var x = St.parseKey(k); return x.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); }
  var dOpen = {};   // which "more" sections are open; survives re-renders
  function disc(id, summary, nodes, openDefault) {
    var det = h('details', { class: 'more' }, [h('summary', {}, [summary])].concat(nodes));
    if (dOpen[id] === undefined ? openDefault : dOpen[id]) det.open = true;
    det.addEventListener('toggle', function () { dOpen[id] = det.open; });
    return det;
  }
  function seasonInfo() {
    var now = new Date(), s = state.season, a = s.start && St.parseKey(s.start), b = s.end && St.parseKey(s.end), has = a && b && b > a, prep = has && now < a;
    var pct = has && !prep ? Math.max(0, Math.min(1, (now - a) / (b - a))) : 0;
    return { pct: pct, text: !has ? 'No season set' : prep ? Math.ceil((a - now) / 86400000) + ' days to start' : 'Day ' + Math.max(1, Math.ceil((now - a) / 86400000) + 1) + ' of ' + Math.round((b - a) / 86400000) };
  }
  function miniRing(pct) {
    var C = 2 * Math.PI * 40, svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('class', 'mini-ring');
    [['track', 0], ['arc', C * (1 - pct)]].forEach(function (x) {
      var c = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); c.setAttribute('class', x[0]); c.setAttribute('cx', 50); c.setAttribute('cy', 50); c.setAttribute('r', 40);
      c.setAttribute('fill', 'none'); c.setAttribute('stroke-width', 13); c.setAttribute('stroke-linecap', 'round'); c.setAttribute('stroke-dasharray', C); c.setAttribute('stroke-dashoffset', x[1]); svg.appendChild(c); });
    return svg;
  }

  function renderToday() {
    var today = St.dateKey(), d = St.day(today), t = new Date(), dw = t.getDay(), nowM = t.getHours() * 60 + t.getMinutes();
    var dash = h('div', { class: 'dash' }), si = seasonInfo();
    var classDay = Adapt.classDay(state, today);

    // --- header: date, goal, season, weather ---
    var plc = Adapt.placeFor(state, today).place, wxc = Adapt.wxFor(state, plc), w = wxc ? Adapt.at(wxc, today, '12:00') : null;
    var wxText = w ? (plc === 'school' ? 'School' : 'Home') + ' · feels ' + Math.round(w.feels) + '°F' + (Adapt.kind(w.code) ? ', ' + Adapt.kind(w.code) : '') : null;
    dash.appendChild(h('header', { class: 'dhead' }, [
      h('div', { class: 'dtitle' }, [h('h1', { text: t.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) }),
        state.goal.title ? h('p', { class: 'dgoal', text: state.goal.title }) : null]),
      h('div', { class: 'dchips' }, [
        h('span', { class: 'chip-s', title: 'Season progress' }, [miniRing(si.pct), document.createTextNode(si.text)]),
        h('button', { class: 'chip-s btn', title: 'Weather and place', text: wxText || 'Add town for weather', onclick: function () { dOpen.where = true; renderTab(); var e = document.getElementById('where'); if (e) e.scrollIntoView({ block: 'center' }); } })])
    ].filter(Boolean)));

    // --- alerts (only when needed, slim) ---
    var alerts = [];
    var gap = L.daysSinceActivity(state);
    if (gap >= 3) {
      var best = Object.keys(state.days).sort().reverse().filter(function (k) { return state.days[k].goodMoment; }).slice(0, 2);
      if (best.length) alerts.push(h('div', { class: 'alert soft' }, [h('strong', { text: 'Welcome back. ' }), document.createTextNode('No reset, no lecture. Good moments so far: ' + best.map(function (k) { return state.days[k].goodMoment; }).join(' / ') + ' Pick the smallest version today.')]));
    }
    var yk = St.dateKey(St.addDays(t, -1)), yd = St.day(yk);
    var slipped = state.habits.filter(function (x) { return L.habitMissedYesterday(state, x); });
    if (slipped.length) {
      yd.miss = yd.miss || {};
      var c = h('div', { class: 'alert' }, [h('strong', { text: slipped.map(function (x) { return (x.name || 'A habit').replace(/,.*$/, ''); }).join(', ') + ' slipped yesterday. ' })]);
      var open1 = slipped.filter(function (x) { return !yd.miss[x.id]; })[0];
      slipped.filter(function (x) { return yd.miss[x.id]; }).forEach(function (hb) {
        var m = MISS.filter(function (x) { return x[0] === yd.miss[hb.id]; })[0];
        c.appendChild(document.createTextNode((m ? m[1] : 'Noted.') + ' Smaller step today: ' + (hb.badDay || 'the bad-day version') + ', it counts fully. '));
      });
      if (open1) {
        c.appendChild(document.createTextNode(slipped.length > 1 ? 'What got in the way with ' + (open1.name || 'the first one').replace(/,.*$/, '') + '?' : 'What got in the way?'));
        var wrap = h('div'); MISS.forEach(function (m) { wrap.appendChild(h('button', { class: 'chip', text: m[0], onclick: function () { yd.miss[open1.id] = m[0]; persist(); renderTab(); } })); }); c.appendChild(wrap);
      }
      alerts.push(c);
    }
    alerts.forEach(function (a) { a.classList.add('span2'); dash.appendChild(a); });

    // --- left: the day as one timeline (classes, study, training, Japanese, reminders, sleep) ---
    var tgt = L.sleepTarget(state, today), ses = L.sessionFor(state, today), wdone = L.workoutDone(state, today);
    var rows = state.schedule.filter(function (s) { return +s.dow === dw && (s.type !== 'class' || classDay) && (s.type !== 'study' || classDay); })
      .map(function (s) { return { start: s.start, end: s.end, label: s.label, type: s.type || 'other' }; });
    L.remindersForDay(state, today).filter(function (r) { return !r.muted; }).forEach(function (r) {
      var hit = rows.filter(function (x) { return !x.rem && x.type !== 'rem' && Math.abs(L.mins(x.start) - L.mins(r.time)) <= 10; })[0];
      if (hit) hit.rem = r; else rows.push({ start: r.time, label: r.label, type: 'rem', rem: r });
    });
    if (tgt) { rows.push({ start: tgt.wake, label: 'Wake up', type: 'sleep', fixed: 'first' }); rows.push({ start: tgt.bed, label: 'In bed by', type: 'sleep', fixed: 'last' }); }
    rows.sort(function (a, b) { var ka = a.fixed === 'last' ? 9999 : (a.fixed === 'first' ? -1 : L.mins(a.start)), kb = b.fixed === 'last' ? 9999 : (b.fixed === 'first' ? -1 : L.mins(b.start)); return ka - kb; });
    var nextMarked = false, hasTrainRow = rows.some(function (x) { return x.type === 'train'; });
    var tl = h('div', { class: 'tl' });
    rows.forEach(function (x) {
      var s = L.mins(x.start), e = x.end ? L.mins(x.end) : s + 30, cls = 'tl-row tl-' + x.type;
      if (x.fixed !== 'last' && e <= nowM) cls += ' past'; else if (x.fixed !== 'last' && s <= nowM) cls += ' now'; else if (!nextMarked && x.fixed !== 'last') { cls += ' next'; nextMarked = true; }
      var kids = [h('span', { class: 'tl-time', text: cf(x.start) + (x.end ? '\u2013' + cf(x.end) : '') }), h('span', { class: 'tl-label', text: x.label })];
      if (x.rem) kids.push(h('span', { class: 'bell', title: 'Reminder: ' + x.rem.label, 'aria-label': 'Reminder at ' + cf(x.rem.time), text: '\uD83D\uDD14' }));
      if (x.type === 'train' && ses.exercises.length) kids.push(h('button', { class: 'small tl-act' + (wdone ? '' : ' primary'), text: wdone ? 'Done \u2713' : 'Open', onclick: function () { go('train'); } }));
      tl.appendChild(h('div', { class: cls }, kids));
    });
    if (!hasTrainRow && ses.exercises.length) tl.appendChild(h('div', { class: 'tl-row tl-train' }, [h('span', { class: 'tl-time', text: ses.kind === 'backup' ? 'Backup day' : 'Training' }), h('span', { class: 'tl-label', text: L.sessionsThisWeek(state) + ' of ' + state.training.weeklyTarget + ' this week' }),
      h('button', { class: 'small tl-act' + (wdone ? '' : ' primary'), text: wdone ? 'Done \u2713' : 'Open', onclick: function () { go('train'); } })]));
    if (!rows.length) tl.appendChild(h('p', { class: 'placeholder', text: 'Nothing scheduled.' }));
    var dayHead = h('div', { class: 'phead' }, [h('h2', { text: 'Today' }), h('span', { class: 'muted', text: ses.exercises.length ? L.sessionsThisWeek(state) + ' of ' + state.training.weeklyTarget + ' workouts this week' : '' })]);
    dash.appendChild(h('section', { class: 'panel' }, [dayHead, tl]));

    // --- right: check-in (habits, sleep, Japanese) and the 1 to 3 things ---
    var ck = h('section', { class: 'panel' }, [h('div', { class: 'phead' }, [h('h2', { text: 'Check-in' })])]);
    if (!state.habits.length) ck.appendChild(h('p', { class: 'placeholder', text: 'No habits yet. Add up to 3 on the Plan tab.' }));
    var notStarted = [];
    state.habits.forEach(function (hb) {
      if (hb.createdAt && hb.createdAt > today) { notStarted.push((hb.name || 'A habit').replace(/,.*$/, '') + ' (' + dfmt(hb.createdAt) + ')'); return; }
      var cur = d.habits[hb.id], target = hb.weeklyTarget || 5, count = L.habitWeekCount(state, hb), usedPass = L.passUsed(state, hb) && cur !== 'pass';
      function mark(v) { if (d.habits[hb.id] === v) delete d.habits[hb.id]; else d.habits[hb.id] = v; persist(); renderTab(); }
      var pips = h('span', { class: 'pips' }); for (var i = 0; i < target; i++) pips.appendChild(h('i', { class: i < count ? 'on' : '' }));
      ck.appendChild(h('div', { class: 'ck-row' }, [
        h('div', { class: 'ck-main' }, [h('span', { class: 'ck-name', text: hb.name || '(unnamed habit)' }),
          h('div', { class: 'ck-sub' }, [pips, h('span', { text: count + '/' + target }), cur || !hb.badDay ? null : h('span', { class: 'ck-hint', title: hb.badDay, text: 'Bad day: ' + hb.badDay })].filter(Boolean))]),
        h('div', { class: 'seg3' }, [
          h('button', { class: 'small' + (cur === 'normal' ? ' on' : ''), title: hb.normal || '', text: 'Done', onclick: function () { mark('normal'); } }),
          h('button', { class: 'small' + (cur === 'badDay' ? ' on' : ''), title: hb.badDay || '', text: 'Bad day', onclick: function () { mark('badDay'); } }),
          h('button', { class: 'small' + (cur === 'pass' ? ' on' : ''), title: usedPass ? 'Free pass already used this week' : 'This week\'s free pass', text: 'Pass', disabled: usedPass, onclick: function () { mark('pass'); } })])
      ]));
    });
    if (notStarted.length) ck.appendChild(h('div', { class: 'ck-row dim' }, [h('span', { class: 'muted', text: 'Habits starting soon: ' + notStarted.join(', ') })]));
    // Sleep
    var firstPlan = state.sleepPlan.map(function (x) { return x.from; }).filter(Boolean).sort()[0];
    ck.appendChild(h('div', { class: 'ck-row' }, [
      h('div', { class: 'ck-main' }, [h('span', { class: 'ck-name', text: 'Sleep' }), h('div', { class: 'ck-sub' }, [h('span', { text: tgt ? 'target ' + cf(tgt.wake) + ' up, ' + cf(tgt.bed) + ' bed' : (firstPlan ? 'plan starts ' + dfmt(firstPlan) : 'no plan yet') })])]),
      h('div', { class: 'times' }, [h('label', {}, [document.createTextNode('Woke'), timeIn(d, 'wake')]), h('label', {}, [document.createTextNode('In bed'), timeIn(d, 'bed')])])]));
    // Japanese
    var jrow = h('div', { class: 'seg3' });
    [10, 20, 30].forEach(function (n) { jrow.appendChild(h('button', { class: 'small', text: '+' + n, title: 'Add ' + n + ' minutes', onclick: function () { d.jpMinutes = (d.jpMinutes || 0) + n; persist(); renderTab(); } })); });
    jrow.appendChild(h('button', { class: 'small danger', text: '\u21BA', title: 'Reset minutes', 'aria-label': 'Reset Japanese minutes', onclick: function () { var was = d.jpMinutes || 0; d.jpMinutes = 0; persist(); renderTab(); if (was) Polish.undoToast('Japanese minutes reset', function () { d.jpMinutes = was; persist(); renderTab(); }); } }));
    ck.appendChild(h('div', { class: 'ck-row' }, [
      h('div', { class: 'ck-main' }, [h('span', { class: 'ck-name', text: 'Japanese' }), h('div', { class: 'ck-sub' }, [h('span', { text: (d.jpMinutes || 0) + ' min' + (state.japanese.currentLesson ? ' \u00B7 lesson ' + state.japanese.currentLesson : '') }),
        HUB() ? h('a', { class: 'hub', href: HUB(), target: '_blank', rel: 'noopener', text: 'Hub \u2197' }) : null].filter(Boolean))]), jrow]));

    // Things
    var things = h('div', { class: 'things' });
    d.things.forEach(function (th) {
      var cb = h('input', { type: 'checkbox' }); cb.checked = !!th.done;
      cb.addEventListener('change', function () { th.done = cb.checked; if (th.taskId) { var tk = state.tasks.filter(function (x) { return x.id === th.taskId; })[0]; if (tk) tk.done = th.done; } persist(); renderTab(); });
      var del = h('button', { class: 'small danger x', 'aria-label': 'Remove', title: 'Remove', text: '\u00D7', onclick: function () {
        var at = d.things.indexOf(th); d.things.splice(at, 1); persist(); renderTab();
        Polish.undoToast('Removed "' + th.text + '"', function () { d.things.splice(Math.min(at, d.things.length), 0, th); persist(); renderTab(); }); } });
      things.appendChild(h('div', { class: 'row thing' }, [h('label', { class: 'check grow' }, [cb, h('span', { class: th.done ? 'done-text' : '', text: th.text })]), del]));
    });
    var thingsPanel = h('section', { class: 'panel' }, [h('div', { class: 'phead' }, [h('h2', { text: 'Your 1 to 3 things' }), h('span', { class: 'muted', text: d.things.length ? d.things.filter(function (x) { return x.done; }).length + ' of ' + d.things.length + ' done' : '' })]), things]);
    if (d.things.length < S.MAX_DAY_THINGS) {
      var picked = d.things.map(function (x) { return x.taskId; });
      var due = state.tasks.filter(function (x) { return !x.done && picked.indexOf(x.id) < 0; }).sort(function (a, b) { return (a.date || '9999') < (b.date || '9999') ? -1 : 1; }).slice(0, 3);
      var inp = h('input', { type: 'text', placeholder: d.things.length ? 'Another thing (optional)' : 'What matters today?' });
      var add = function () { var v = inp.value.trim(); if (!v) return; d.things.push({ id: St.uid(), text: v, done: false }); persist(); renderTab(); };
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') add(); });
      thingsPanel.appendChild(h('div', { class: 'row add-row' }, [inp, h('button', { class: 'small primary', text: 'Add', onclick: add })]));
      if (due.length) thingsPanel.appendChild(disc('coming', 'Coming up (' + due.length + ')', due.map(function (tk) {
        return h('button', { class: 'chip', text: (tk.date ? dfmt(tk.date) + ' \u00B7 ' : '') + tk.text, onclick: function () { d.things.push({ id: St.uid(), text: tk.text, done: false, taskId: tk.id }); persist(); renderTab(); } }); }), false));
    } else thingsPanel.appendChild(h('p', { class: 'muted', style: 'margin:6px 0 0', text: 'Three is plenty. Finish these first.' }));
    dash.appendChild(h('div', { class: 'stack' }, [ck, thingsPanel]));

    // --- more, one line each, closed until you want them ---
    var more = h('div', { class: 'span2 mores' });
    Adapt.loadWeather(state, plc, function (c) { if (c && currentTab === 'today' && (!wxc || c.at !== wxc.at)) renderTab(); });
    var ideaCard = Adapt.ideas(state, today, renderTab);
    if (ideaCard) { var ideaNodes = Array.prototype.slice.call(ideaCard.childNodes).filter(function (n) { return n.tagName !== 'H2'; }); more.appendChild(disc('ideas', 'Ideas that fit today', ideaNodes, false)); }
    var whereNodes = Array.prototype.slice.call(Adapt.card(state, today, renderTab).childNodes).filter(function (n) { return n.tagName !== 'H2'; });
    var wd = disc('where', wxText ? 'Weather and place: ' + wxText : 'Weather and place: add a town', whereNodes, false); wd.id = 'where'; more.appendChild(wd);
    var firstWeek = St.parseKey(state.settings.startedOn || today), inWeek1 = (t - firstWeek) / 86400000 < 7;
    var evNodes = [];
    if (inWeek1) { evNodes.push(h('label', { text: 'Quick recap: where did your time really go today?' })); var rt = h('textarea', { placeholder: 'A line or two.' }); rt.value = d.recap || ''; rt.addEventListener('input', function () { d.recap = rt.value; persist(); }); evNodes.push(rt); }
    evNodes.push(h('label', { text: 'One good moment from today' }));
    var ta = h('textarea', { placeholder: 'A small moment is fine.' }); ta.value = d.goodMoment || ''; ta.addEventListener('input', function () { d.goodMoment = ta.value; persist(); }); evNodes.push(ta);
    more.appendChild(disc('evening', 'Evening: one good moment' + (d.goodMoment ? ' \u2713' : ''), evNodes, t.getHours() >= 18 && !d.goodMoment));
    dash.appendChild(more);
    return [dash];
  }
  function timeIn(d, key) {
    var i = h('input', { type: 'time', value: d[key] || '' });
    i.addEventListener('change', function () { d[key] = i.value; persist(); });
    return i;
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
      h('p', { text: 'While the app is open, reminders show on their own. To get them while the app is closed, turn on Closed-app reminders below (needs a one-time setup).' }),
      h('p', { class: 'muted', text: 'On iPhone, web notifications only work once the app is added to the Home Screen (iOS 16.4 or later). Open it from the Home Screen icon, then allow notifications below.' }),
      h('p', { class: 'muted', text: 'Status: notifications ' + perm + (standalone ? ', running from Home Screen.' : ', running in a normal browser tab (on iPhone, add to Home Screen first).') })]);
    rc.appendChild(h('button', { class: 'primary', style: 'margin-right:8px;margin-bottom:8px', text: 'Allow notifications', disabled: !supported, onclick: function () {
      Notification.requestPermission().then(function (p) { state.settings.remindersAsked = true; persist(); toast('Permission: ' + p); renderTab(); }); } }));
    rc.appendChild(h('button', { style: 'margin-bottom:8px', text: 'Send test notification', disabled: !supported, onclick: testNotification }));
    out.push(rc);

    // Closed-app reminders (push server on Cloudflare; see push-server/worker.js)
    var pc = card([h('h2', { text: 'Closed-app reminders' })]);
    var ps = state.settings.push || (state.settings.push = { url: '', secret: '' });
    if (!Push.supported()) {
      pc.appendChild(h('p', { class: 'muted', text: 'This browser cannot receive them. On iPhone, open the app from the Home Screen icon (iOS 16.4 or newer).' }));
    } else if (Push.enabled()) {
      pc.appendChild(h('p', { text: 'On for this device. Reminders arrive even when the app is closed, for the next 7 days each time you open the app.' }));
      pc.appendChild(h('p', { class: 'muted', text: 'The server holds only this device\'s push address and reminder times. Reminder wording never leaves your device.' }));
      pc.appendChild(h('div', { class: 'row' }, [
        h('button', { class: 'primary grow', text: 'Send test now', onclick: function () { toast('Sending...'); Push.test().then(function () { toast('Sent. It should appear in a few seconds.'); }).catch(function (e) { toast(e.message); }); } }),
        h('button', { class: 'small', text: 'Turn off', onclick: function () { Push.disable().then(renderTab); } })]));
    } else {
      pc.appendChild(h('p', { class: 'muted', text: 'Needs a free Cloudflare Worker you set up once. Enter its address and your secret (make one here, then paste the same one into Cloudflare). On your second device the two values arrive by sync; just tap Turn on.' }));
      var urlIn = h('input', { type: 'text', value: ps.url || '', placeholder: 'https://goal-push.yourname.workers.dev', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', inputmode: 'url' });
      var secIn = h('input', { type: 'password', value: ps.secret || '', placeholder: 'Secret', autocomplete: 'new-password', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false' });
      pc.appendChild(h('label', { text: 'Worker address' })); pc.appendChild(urlIn);
      pc.appendChild(h('label', { text: 'Secret' })); pc.appendChild(secIn);
      pc.appendChild(h('div', { class: 'row', style: 'margin-top:8px' }, [
        h('button', { class: 'small', text: 'Make a secret', onclick: function () { secIn.value = Push.secret(); secIn.type = 'text'; toast('Copy it now, then paste it into Cloudflare.'); } }),
        h('button', { class: 'small', text: 'Show / hide', onclick: function () { secIn.type = secIn.type === 'password' ? 'text' : 'password'; } }),
        h('button', { class: 'small', text: 'Copy secret', onclick: function () { if (navigator.clipboard && secIn.value) navigator.clipboard.writeText(secIn.value).then(function () { toast('Copied'); }); } })]));
      pc.appendChild(h('button', { class: 'primary', style: 'margin-top:10px', text: 'Turn on', onclick: function () {
        ps.url = Push.cleanUrl(urlIn.value); ps.secret = secIn.value.trim(); persist();
        Push.enable().then(function () { toast('On. Tap Send test now.'); renderTab(); }).catch(function (e) { toast(e.message); }); } }));
    }
    out.push(pc);

    // Private sync: set up once per device, then it runs by itself (see js/sync.js for how devices are merged safely)
    var sy = Sync.cfg(), sc = card([h('h2', { text: 'Sync between devices' })]);
    if (sy.connected) {
      sc.appendChild(h('p', { text: 'Connected. Changes sync within a few seconds while the app is open, and when you come back to it.' }));
      sc.appendChild(h('p', { class: 'muted', text: sy.lastError ? 'Last try failed: ' + sy.lastError + '. It will retry.' : 'Last synced ' + new Date(sy.lastSync).toLocaleString() + '.' }));
      if (sy.lastConflicts && sy.lastConflicts.length) sc.appendChild(h('p', { class: 'hint', text: 'Two devices edited the same thing (' + sy.lastConflicts.length + '). The newer edit was kept; nothing else was lost.' }));
      sc.appendChild(h('div', { class: 'row' }, [
        h('button', { class: 'primary grow', text: 'Sync now', onclick: function () { toast('Syncing...'); Sync.run({ manual: true }).then(function (r) { toast(r.changed ? 'Synced. Updated from your other device.' : 'Synced.'); renderTab(); }).catch(function (e) { toast(e.message); renderTab(); }); } }),
        h('button', { class: 'small danger', text: 'Disconnect', onclick: function () { if (confirm('Stop syncing on this device? Your data here stays. You can reconnect later.')) { Sync.disconnect(); renderTab(); } } })]));
      sc.appendChild(h('p', { class: 'muted', text: 'Stored encrypted in your private repo. The passphrase and token are saved on this device so you never retype them. One exception: phone times sent by your iPhone shortcut sit in that private repo unencrypted.' }));
    } else {
      sc.appendChild(h('p', { class: 'muted', text: 'One-time setup on each device. After this, syncing is automatic: no sign-in, no buttons. Your data is encrypted with your passphrase before it leaves the device, and stored in a private GitHub repo you own. The repo name, token and passphrase are remembered on this device. One exception: phone times sent by your iPhone shortcut sit in that private repo unencrypted.' }));
      var repoIn = h('input', { type: 'text', value: sy.repo || '', placeholder: 'yourname/your-private-repo', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', inputmode: 'url' });
      var tokIn = h('input', { type: 'password', value: '', placeholder: 'Fine-grained token (that repo only)', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false' });
      var passIn = h('input', { type: 'password', placeholder: 'Passphrase (8 or more characters)', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false' });
      var repIn = h('input', { type: 'password', placeholder: 'Type the passphrase again', autocomplete: 'off', style: 'display:none' });
      sc.appendChild(h('label', { text: 'Private repo' })); sc.appendChild(repoIn);
      sc.appendChild(h('label', { text: 'Access token' })); sc.appendChild(tokIn);
      sc.appendChild(h('label', { text: 'Passphrase' })); sc.appendChild(passIn);
      sc.appendChild(repIn);
      sc.appendChild(h('button', { class: 'primary block', style: 'margin-top:12px', text: 'Connect this device', onclick: function () {
        if (!repoIn.value.trim() || !tokIn.value.trim()) { toast('Add the repo and the token.'); return; }
        if (passIn.value.length < 8) { toast('Use a passphrase of at least 8 characters.'); return; }
        toast('Connecting...');
        Sync.connect(repoIn.value, tokIn.value, passIn.value, repIn.style.display === 'none' ? undefined : repIn.value).then(function () { toast('Connected. It syncs by itself from now on.'); renderTab(); })
          .catch(function (e) {
            if (e.code === 'NEW_REPO') { repIn.style.display = ''; repIn.focus(); toast('Nothing saved there yet, so this is your first device. Type the passphrase again to be sure.'); }
            else toast(e.message);
          }); } }));
    }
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
          var connected = Sync.cfg().connected;
          var msg = connected
            ? 'WARNING: this device is connected to sync. Importing replaces everything here, and the replacement then syncs to ALL your connected devices, including your logs. A backup of the current data is saved first. To load a plan on a new device, import BEFORE connecting. Import anyway?'
            : 'Import replaces everything currently in the app. A backup of the current data is saved first. Continue?';
          if (!confirm(msg)) return;
          try { localStorage.setItem('goalTracker.v1.beforeImport', St.exportJSON()); } catch (e2) {}
          if (connected) { try { exportFile(); } catch (e3) {} }
          St.importJSON(r.result); state = St.state; applyLook(); toast(connected ? 'Imported. Backup file downloaded.' : 'Imported. Backup kept on this device.'); renderTab();
        } catch (e) { toast('Import failed: ' + e.message); }
      };
      r.readAsText(f); file.value = '';
    });
    bc.appendChild(h('button', { style: 'margin-bottom:8px', text: 'Import JSON', onclick: function () { file.click(); } }));
    bc.appendChild(file);
    out.push(bc);

    // Update plan: add new plan items and refresh rules/activities without touching logged data
    var uc = card([h('h2', { text: 'Update plan' }), h('p', { class: 'muted', text: 'Load a plan update file. It adds new items and refreshes suggestion rules. Everything you logged or edited is kept: days, workouts, weights, skill checks, reviews, ticked tasks and settings. A backup downloads first.' })]);
    var ufile = h('input', { type: 'file', accept: 'application/json,.json', style: 'display:none' });
    ufile.addEventListener('change', function () {
      var f = ufile.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var upd = JSON.parse(r.result);
          if (!confirm('Download a backup, then apply this plan update?')) return;
          exportFile();
          var sum = St.mergePlan(upd); state = St.state; applyLook();
          toast('Plan updated: ' + sum.added + ' added, ' + sum.updated + ' refreshed, ' + sum.kept + ' kept as they were.'); renderTab();
        } catch (e) { toast('Update failed: ' + e.message); }
      };
      r.readAsText(f); ufile.value = '';
    });
    uc.appendChild(h('button', { class: 'primary', text: 'Choose plan update file', onclick: function () { ufile.click(); } }));
    uc.appendChild(ufile); out.push(uc);

    out.push(card([h('h2', { text: 'Erase everything' }),
      h('button', { class: 'danger', text: 'Erase all data on this device', onclick: function () {
        if (confirm('Erase all goals, habits and history on this device? Export first if unsure.')) { St.reset(); state = St.state; applyLook(); toast('Erased'); renderTab(); } } })]));

    out.push(card([h('h2', { text: 'About' }), h('p', { text: 'App version ' + (self.APP_VERSION || '?') }),
      h('button', { class: 'small', text: 'Update now', onclick: function () {
        toast('Checking for the newest version...');
        var clear = window.caches ? caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }) : Promise.resolve();
        var unreg = navigator.serviceWorker ? navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); }) : Promise.resolve();
        Promise.all([clear, unreg]).then(function () { location.reload(); }); } }), h('p', { class: 'muted', text: 'Works offline. No accounts, no tracking.' })]));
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

  // Local notifications while the app is open: schedule today's remaining reminders with timers.
  var timers = [];
  function scheduleReminders() {
    timers.forEach(clearTimeout); timers = [];
    if (!('Notification' in window) || Notification.permission !== 'granted' || !('serviceWorker' in navigator)) return;
    var now = new Date(), nowM = now.getHours() * 60 + now.getMinutes();
    L.remindersForDay(state, St.dateKey()).forEach(function (r) {
      var delay = (L.mins(r.time) - nowM) * 60000 - now.getSeconds() * 1000;
      if (r.muted || delay <= 0 || delay > 86400000) return;
      timers.push(setTimeout(function () {
        navigator.serviceWorker.ready.then(function (reg) { return reg.showNotification(r.label, { body: r.body || 'Open the app', icon: 'icons/icon-192.png', tag: 'rem-' + r.id + '-' + St.dateKey() }); });
      }, delay));
    });
  }

  // ---------- routing ----------
  // Each tab keeps its own scroll position (HIG: preserve state across tab switches).
  var scrollPos = {};
  var TAB_ORDER = ['today', 'train', 'progress', 'plan', 'settings'], navDepth = 0;
  function go(tab, fromPop) {
    if (tab === currentTab) return;
    var dir = TAB_ORDER.indexOf(tab) > TAB_ORDER.indexOf(currentTab) ? 1 : -1;
    scrollPos[currentTab] = window.scrollY; currentTab = tab;
    if (!fromPop) { try { history.pushState({ tab: tab, d: ++navDepth }, '', '#' + tab); } catch (e) {} }
    renderTab(); window.scrollTo(0, scrollPos[tab] || 0); Polish.pageAnim(dir);
  }
  window.addEventListener('popstate', function (e) { if (e.state && e.state.tab && U.screens[e.state.tab]) { navDepth = e.state.d || 0; go(e.state.tab, true); } });
  U.currentTab = function () { return currentTab; };
  U.canBack = function () { return !!(history.state && history.state.d > 0); };
  var navbar = document.getElementById('navbar');
  function updateNavbar() {
    var h1 = view.querySelector('h1'); navbar.textContent = h1 ? h1.textContent : (currentTab === 'today' ? 'Today' : '');
    navbar.classList.toggle('show', !!h1 && window.scrollY > 70);
  }
  window.addEventListener('scroll', function () { navbar.classList.toggle('show', !!navbar.textContent && window.scrollY > 70); }, { passive: true });
  function renderTab() {
    var sy = window.scrollY;
    view.textContent = '';
    var fn = U.screens[currentTab] || renderToday;
    fn().forEach(function (n) { view.appendChild(n); });
    document.querySelectorAll('#tabbar button').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === currentTab); });
    Polish.placeGlide();
    window.scrollTo(0, sy);
    updateNavbar();
    scheduleReminders();
  }
  U.rerender = renderTab; U.go = go; U.applyLook = applyLook; U.getState = function () { return St.state; };
  U.screens.today = renderToday; U.screens.settings = renderSettings;
  document.querySelectorAll('#tabbar button').forEach(function (b) {
    b.addEventListener('click', function () { if (b.dataset.tab === currentTab) window.scrollTo({ top: 0, behavior: 'smooth' }); else go(b.dataset.tab); });  // tap the active tab to scroll to top
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && currentTab === 'today') renderTab(); });

  var hashTab = (location.hash || '').replace('#', '');
  if (U.screens[hashTab]) currentTab = hashTab;   // deep link, e.g. index.html#train
  try { history.replaceState({ tab: currentTab, d: 0 }, '', '#' + currentTab); } catch (e) {}
  renderTab();
  // Automatic sync: refresh the screen after another device's changes arrive, unless you are typing.
  Sync.onChange(function (changed) {
    var ae = document.activeElement, typing = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT');
    if (!typing && (changed || currentTab === 'settings')) { applyLook(); renderTab(); }
  });
  Sync.start();

  // "Updated" moment: shown once per version, so you can see the new version actually arrived.
  (function () {
    var KEY = 'goalTracker.seenVersion', seen = null;
    try { seen = localStorage.getItem(KEY); } catch (e) {}
    if (seen === self.APP_VERSION) return;
    try { localStorage.setItem(KEY, self.APP_VERSION); } catch (e) {}
    var ov = h('div', { id: 'updated', role: 'dialog', 'aria-label': 'App updated' }, [
      h('div', { class: 'upd-card' }, [
        h('div', { class: 'upd-seal', text: '\u65B0' }),
        h('h2', { text: 'Updated' }),
        h('p', { class: 'muted', text: 'Version ' + self.APP_VERSION }),
        h('ul', {}, (self.APP_NOTES || []).map(function (n) { return h('li', { text: n }); })),
        h('button', { class: 'primary block', text: 'Continue', onclick: close })])]);
    function close() { ov.classList.add('out'); setTimeout(function () { ov.remove(); }, 300); clearTimeout(t); }
    var t = setTimeout(close, 7000);
    document.body.appendChild(ov);
  })();

  if ('serviceWorker' in navigator) {
    var hadController = !!navigator.serviceWorker.controller, reloadWanted = false;
    // A new version took over: reload so you are on it, but never while you are typing (it would lose keystrokes).
    function maybeReload() {
      var ae = document.activeElement;
      if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) { reloadWanted = true; return; }
      location.reload();
    }
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (hadController) maybeReload(); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && reloadWanted) location.reload();                  // safe moment: the app is in the background
      else if (!document.hidden && navigator.serviceWorker.getRegistration) navigator.serviceWorker.getRegistration().then(function (r) { if (r) r.update(); });
    });
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (r) { r.update(); }).catch(function (e) { console.warn('SW registration failed', e); });
    });
  }
})();
