/* train.js - Train tab: today's workout (prefilled from last time), skill tests, body weight. */
(function () {
  var St = Store, L = Logic, U = UI, h = U.h, card = U.card, persist = U.persist;

  function render() {
    var state = St.state, today = St.dateKey(), d = St.day(today), out = [];
    var tr = state.training, ses = L.sessionFor(state, today);
    out.push(h('p', { class: 'eyebrow', text: 'Train' }), h('h1', { text: ses.kind === 'rest' ? 'Rest day' : (ses.kind === 'backup' ? 'Backup day' : 'Today\'s workout') }));
    out.push(h('p', { class: 'muted', text: L.sessionsThisWeek(state) + ' of ' + (tr.weeklyTarget || 3) + ' sessions this week. Backup days count fully.' }));
    if (!tr.weeklyTarget && !Object.keys(tr.sessions).length) out.push(card([h('p', { class: 'placeholder', text: 'No training plan loaded yet. Import your plan in Settings.' })]));

    var w = d.workout || (d.workout = { done: false, feel: '', ex: {} });
    if (tr.warmup && ses.exercises.length) out.push(card([h('h2', { text: 'Warm up' }), h('p', { text: tr.warmup })], 'soft'));

    if (!ses.exercises.length) {
      out.push(card([h('p', { text: ses.kind === 'rest' ? 'Rest is part of the plan. Walk, stretch, sleep.' : 'No session planned for today.' })]));
    }
    // Draft values: saved log, else last time, else the low end of the range
    var draft = {};
    ses.exercises.forEach(function (ex) {
      var saved = w.ex[ex.id], last = L.lastLog(St.state, ex.id, today), n = ex.sets || 3;
      var sets = saved && saved.sets ? saved.sets.slice() : [];
      for (var i = sets.length; i < n; i++) sets.push(last && last.sets[i] != null ? last.sets[i] : (ex.low || ''));
      draft[ex.id] = { sets: sets, load: saved ? saved.load : (last ? last.load : ''), last: last };
      var dr = draft[ex.id];
      var c = card([h('h2', { text: ex.name }),
        h('p', { class: 'muted', text: n + ' sets of ' + ex.low + (ex.high && ex.high !== ex.low ? ' to ' + ex.high : '') + (ex.unit === 'sec' ? ' seconds' : ' reps') + (ex.note ? '. ' + ex.note : '') })]);
      if (last) c.appendChild(h('p', { class: 'muted', text: 'Last time (' + last.date.slice(5) + '): ' + last.sets.join(', ') + (last.load ? ' with ' + last.load : '') }));
      var hint = L.progression(ex, last); if (hint) c.appendChild(h('p', { class: 'hint', text: hint }));
      var row = h('div', { class: 'sets' });
      dr.sets.forEach(function (v, i) {
        var inp = h('input', { type: 'number', inputmode: 'numeric', value: v, 'aria-label': 'Set ' + (i + 1) });
        inp.addEventListener('input', function () { dr.sets[i] = inp.value === '' ? '' : +inp.value; if (w.done) save(); }); row.appendChild(inp);
      });
      c.appendChild(row);
      var ld = h('input', { type: 'text', value: dr.load || '', placeholder: 'Weight or band (optional)' });
      ld.addEventListener('input', function () { dr.load = ld.value; if (w.done) save(); });
      c.appendChild(ld); out.push(c);
    });
    function save() { ses.exercises.forEach(function (ex) { w.ex[ex.id] = { sets: draft[ex.id].sets.filter(function (n) { return n !== ''; }), load: draft[ex.id].load || '' }; }); persist(); }

    if (ses.exercises.length) {
      var fc = card([]);
      if (!w.done) {
        fc.appendChild(h('button', { class: 'primary block', text: 'Log it as done', onclick: function () { w.done = true; w.kind = 'full'; save(); U.toast('Logged. Nice work.'); U.rerender(); } }));
        fc.appendChild(h('button', { class: 'block', style: 'margin-top:8px', text: 'Bad day version' + (tr.bad ? ': ' + tr.bad : ''), onclick: function () {
          w.done = true; w.kind = 'badDay'; persist(); U.toast('Counts fully. You showed up.'); U.rerender(); } }));
        fc.appendChild(h('p', { class: 'muted', style: 'margin-top:8px', text: 'Stop with about two good reps left. If a joint hurts, swap that move today.' }));
      } else {
        fc.appendChild(h('h2', { text: 'Done' }));
        fc.appendChild(h('p', { class: 'muted', text: 'How did that feel?' }));
        var seg = h('div', { class: 'seg' });
        [['good', 'Good'], ['ok', 'OK'], ['rough', 'Rough']].forEach(function (f) {
          seg.appendChild(h('button', { class: w.feel === f[0] ? 'on' : '', text: f[1], onclick: function () { w.feel = f[0]; persist(); U.rerender(); } }));
        });
        fc.appendChild(seg);
        var feels = L.lastTwoFeel(St.state);
        if (feels.length === 2 && feels[0] === 'rough' && feels[1] === 'rough') fc.appendChild(h('p', { class: 'hint', text: 'Two rough sessions in a row. Next time, make it easier: fewer sets, or a different session. That is smart, not weak.' }));
        fc.appendChild(h('button', { class: 'small danger', style: 'margin-top:10px', text: 'Undo "done"', onclick: function () { w.done = false; persist(); U.rerender(); } }));
      }
      out.push(fc);
    }

    // Skill test: pull-ups and ladder
    var sk = card([h('h2', { text: 'Skill check' }), h('p', { class: 'muted', text: 'Log a strict max now and then, not every day.' })]);
    var pu = h('input', { type: 'number', inputmode: 'numeric', placeholder: 'Strict pull-ups in a row' });
    var ladder = tr.ladder || [], ls = h('select', {}, [h('option', { value: '', text: 'L-sit step reached (optional)' })].concat(ladder.map(function (x) { return h('option', { value: x, text: x }); })));
    sk.appendChild(pu); sk.appendChild(h('div', { style: 'height:8px' })); sk.appendChild(ls); sk.appendChild(h('div', { style: 'height:10px' }));
    sk.appendChild(h('button', { class: 'primary', text: 'Save skill check', onclick: function () {
      if (pu.value === '' && !ls.value) { U.toast('Enter pull-ups or an L-sit step.'); return; }
      state.skillTests.push({ date: today, pullups: pu.value === '' ? '' : +pu.value, lsit: ls.value }); persist(); U.toast('Saved'); U.rerender(); } }));
    var best = L.bestPullups(state);
    sk.appendChild(h('p', { class: 'muted', style: 'margin-top:10px', text: 'Best pull-ups: ' + (best || '-') + (tr.pullupGoal ? ' (solid target ' + tr.pullupGoal + ')' : '') + '. L-sit: ' + (L.ladderLevel(state) >= 0 ? ladder[L.ladderLevel(state)] : '-') + '.' }));
    out.push(sk);

    // Body weight (weekly)
    var bw = card([h('h2', { text: 'Body weight' }), h('p', { class: 'muted', text: 'Once a week, same time of day. Sunday works.' })]);
    var wi = h('input', { type: 'number', inputmode: 'decimal', step: '0.1', placeholder: 'lb', value: state.weights[today] || '' });
    bw.appendChild(h('div', { class: 'row' }, [wi, h('button', { class: 'primary', text: 'Save', onclick: function () {
      if (wi.value === '') { delete state.weights[today]; } else state.weights[today] = +wi.value; persist(); U.toast('Saved'); U.rerender(); } })]));
    var keys = Object.keys(state.weights).sort();
    var pts = keys.map(function (k) { return { x: St.parseKey(k).getTime(), y: state.weights[k] }; });
    var tg = state.goal.targets.filter(function (x) { return /weight/i.test(x.name); })[0];
    var lines = tg && tg.solid ? [{ y: parseFloat(tg.solid), label: 'solid ' + tg.solid }] : [];
    bw.appendChild(U.lineChart(pts, { lines: lines }));
    out.push(bw);
    return out;
  }
  UI.screens.train = render;
})();
