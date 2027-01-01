/* progress.js - Progress tab: weeks on track, strength score, calendar, charts, Sunday review, monthly recap. */
(function () {
  var St = Store, L = Logic, U = UI, h = U.h, card = U.card, persist = U.persist;

  function dayScore(state, k) {
    var d = state.days[k]; if (!d) return 0;
    var n = Object.keys(d.habits || {}).length + (d.workout && d.workout.done ? 1 : 0) + (d.jpMinutes > 0 ? 1 : 0);
    return Math.min(4, n);
  }
  function calendar(state) {
    var weeks = 12, start = St.addDays(L.weekStart(new Date()), -7 * (weeks - 1)), grid = h('div', { class: 'cal' });
    for (var c = 0; c < weeks; c++) {
      var col = h('div', { class: 'calcol' });
      for (var r = 0; r < 7; r++) {
        var dt = St.addDays(start, c * 7 + r), k = St.dateKey(dt), future = dt > new Date();
        col.appendChild(h('i', { class: 'lv' + (future ? 'f' : dayScore(state, k)), title: k }));
      }
      grid.appendChild(col);
    }
    return grid;
  }
  function monthRecap(state) {
    var mk = St.monthKey(), keys = Object.keys(state.days).filter(function (k) { return k.indexOf(mk) === 0; });
    var sessions = 0, jp = 0, habitDays = 0;
    keys.forEach(function (k) { var d = state.days[k]; if (d.workout && d.workout.done) sessions++; jp += d.jpMinutes || 0; habitDays += Object.keys(d.habits || {}).length; });
    var ws = Object.keys(state.weights).filter(function (k) { return k.indexOf(mk) === 0; }).sort();
    var wt = ws.length > 1 ? (state.weights[ws[ws.length - 1]] - state.weights[ws[0]]) : null;
    return { sessions: sessions, jp: jp, habitDays: habitDays, weight: wt };
  }

  function render() {
    var state = St.state, out = [], now = new Date(), dw = now.getDay();
    out.push(h('p', { class: 'eyebrow', text: 'Progress' }), h('h1', { text: 'How it is going' }));

    // Weeks on track (no daily streaks)
    var wo = L.weeksOnTrack(state), ws = L.weekStatus(state);
    var c1 = card([h('h2', { text: 'Weeks on track' }),
      h('div', { class: 'bignum' }, [h('b', { text: wo.onTrack + '' }), h('span', { text: ' of ' + wo.done + ' finished weeks' })]),
      h('p', { class: 'muted', text: 'A week is on track when at least ' + ws.need + ' of its ' + ws.items.length + ' targets are met. One missed day cannot wipe it out.' })]);
    ws.items.forEach(function (i) {
      var pips = h('div', { class: 'pips' }); for (var n = 0; n < i.target; n++) pips.appendChild(h('i', { class: n < i.count ? 'on' : '' }));
      c1.appendChild(h('div', { class: 'between' }, [h('span', { text: i.name || 'Habit' }), h('span', { class: 'muted', text: i.count + '/' + i.target })])); c1.appendChild(pips);
    });
    out.push(c1);

    // Strength score and skills
    var sc = L.strengthScore(state);
    var c2 = card([h('h2', { text: 'Strength score' }),
      h('div', { class: 'bignum' }, [h('b', { text: sc === null ? '-' : sc + '' }), h('span', { text: sc === null ? ' set targets to begin' : ' of 100' })]),
      h('p', { class: 'muted', text: 'Pull-ups toward the solid target plus your L-sit step. Honest progress, no prizes.' })]);
    var pp = state.skillTests.filter(function (t) { return t.pullups !== ''; }).map(function (t) { return { x: St.parseKey(t.date).getTime(), y: +t.pullups }; });
    var lines = state.training.pullupGoal ? [{ y: state.training.pullupGoal, label: 'solid ' + state.training.pullupGoal }] : [];
    c2.appendChild(U.lineChart(pp, { lines: lines })); out.push(c2);

    // Calendar and sleep
    var c3 = card([h('h2', { text: 'Last 12 weeks' }), calendar(state),
      h('p', { class: 'muted', text: 'Darker means more done that day. Gaps are just gaps.' })]); out.push(c3);
    var sl = Object.keys(state.days).filter(function (k) { return state.days[k].wake; }).sort().slice(-21).map(function (k) {
      var m = L.mins(state.days[k].wake); return { x: St.parseKey(k).getTime(), y: +(m / 60).toFixed(2) };
    });
    var c4 = card([h('h2', { text: 'Wake time' }), h('p', { class: 'muted', text: 'Hour of day you woke up, last three weeks.' }), U.lineChart(sl, {})]); out.push(c4);

    out.push(Phone.card());

    // Japanese weekly minutes
    var jm = L.weekDays(now).reduce(function (a, k) { return a + ((state.days[k] && state.days[k].jpMinutes) || 0); }, 0);
    out.push(card([h('h2', { text: 'Japanese this week' }), h('div', { class: 'bignum' }, [h('b', { text: jm + '' }), h('span', { text: ' minutes' + (state.japanese.weeklyMinutes ? ' of ' + state.japanese.weeklyMinutes : '') })])]));

    // Monday preview
    var wk = St.weekKey(), rv = state.reviews[wk] || (state.reviews[wk] = { answers: {}, priorities: ['', '', ''] });
    if (!rv.priorities) rv.priorities = ['', '', ''];
    if (dw === 1) {
      var mp = card([h('h2', { text: 'Monday preview' })]);
      var pr = rv.priorities.filter(Boolean); mp.appendChild(h('p', { class: 'muted', text: pr.length ? 'Your priorities for this week:' : 'No priorities set last Sunday. Pick three below.' }));
      pr.forEach(function (p) { mp.appendChild(h('p', { text: '• ' + p })); });
      var upcoming = state.tasks.filter(function (t) { return !t.done && t.date && t.date <= St.dateKey(St.addDays(now, 7)); });
      upcoming.forEach(function (t) { mp.appendChild(h('p', { class: 'muted', text: t.date.slice(5) + ': ' + t.text })); });
      out.push(mp);
    }

    // Sunday review (10 minutes)
    var rc = card([h('h2', { text: 'Sunday review, 10 minutes' }), h('p', { class: 'muted', text: 'Week ' + wk + '. Weigh in (Train tab), look at the bars above, then answer briefly.' })]);
    Schema.REVIEW_PROMPTS.forEach(function (q, i) {
      var ta = h('textarea'); ta.value = rv.answers[i] || ''; ta.addEventListener('input', function () { rv.answers[i] = ta.value; persist(); });
      rc.appendChild(h('label', { text: q })); rc.appendChild(ta);
    });
    rc.appendChild(h('label', { text: 'Next week\'s three priorities' }));
    for (var i = 0; i < 3; i++) (function (i) {
      var inp = h('input', { type: 'text', value: rv.priorities[i] || '', placeholder: 'Priority ' + (i + 1) });
      inp.addEventListener('input', function () { rv.priorities[i] = inp.value; persist(); }); rc.appendChild(inp);
    })(i);
    out.push(rc);

    // Fun thing weekly and new thing monthly
    out.push(listCard('One fun thing this week', 'Plan something just for enjoyment.', state.funThings, 'week', wk, 'Fun thing'));
    out.push(listCard('One new thing this month', 'Try something you have not done before.', state.newThings, 'month', St.monthKey(), 'New thing'));

    // Monthly recap
    var m = monthRecap(state);
    out.push(card([h('h2', { text: 'This month so far' }),
      h('p', { text: m.sessions + ' training sessions, ' + m.habitDays + ' habit check-ins, ' + m.jp + ' minutes of Japanese' + (m.weight !== null ? ', weight ' + (m.weight >= 0 ? '+' : '') + m.weight.toFixed(1) + ' lb' : '') + '.' })]));
    return out;
  }

  function listCard(title, sub, list, periodKey, period, ph) {
    var c = card([h('h2', { text: title }), h('p', { class: 'muted', text: sub })]);
    list.filter(function (x) { return x[periodKey] === period; }).forEach(function (it) {
      var cb = h('input', { type: 'checkbox' }); cb.checked = !!it.done;
      cb.addEventListener('change', function () { it.done = cb.checked; persist(); U.rerender(); });
      c.appendChild(h('div', { class: 'row' }, [
        h('label', { class: 'check grow', style: 'margin:0;color:inherit;font-size:inherit' }, [cb, h('span', { class: it.done ? 'done-text' : '', text: it.text })]),
        h('button', { class: 'small danger', text: 'Remove', onclick: function () { var i = list.indexOf(it); if (i >= 0) list.splice(i, 1); persist(); U.rerender(); } })]));
    });
    var inp = h('input', { type: 'text', placeholder: ph });
    var add = function () { var v = inp.value.trim(); if (!v) return; var o = { id: St.uid(), text: v, done: false }; o[periodKey] = period; list.push(o); persist(); U.rerender(); };
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') add(); });
    c.appendChild(h('div', { class: 'row' }, [inp, h('button', { class: 'primary', text: 'Add', onclick: add })]));
    return c;
  }
  UI.screens.progress = render;
})();
