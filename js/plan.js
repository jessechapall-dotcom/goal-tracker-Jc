/* plan.js - Plan tab: season, goal targets, habits, week schedule, school, sleep plan, cuts, checkpoints, Japanese, reminders.
 * Everything here edits the user's own data; nothing personal is hard-coded. */
(function () {
  var St = Store, S = Schema, L = Logic, U = UI, h = U.h, card = U.card, persist = U.persist, toast = U.toast;
  var DOW = [['0', 'Sun'], ['1', 'Mon'], ['2', 'Tue'], ['3', 'Wed'], ['4', 'Thu'], ['5', 'Fri'], ['6', 'Sat']];
  var TYPES = [['class', 'Class'], ['study', 'Study'], ['train', 'Train'], ['japanese', 'Japanese'], ['other', 'Other']];
  var GRADES = [['', 'No grade yet']].concat(Object.keys(S.GRADE_POINTS).map(function (g) { return [g, g]; }));

  function section(title, open, children) {
    var d = h('details', { class: 'card sec' }, [h('summary', { text: title })].concat(children));
    if (open) d.setAttribute('open', ''); return d;
  }
  function render() {
    var state = St.state, out = [], g = state.goal, s = state.season;
    out.push(h('p', { class: 'eyebrow', text: 'Plan' }), h('h1', { text: 'Your plan' }));
    out.push(h('p', { class: 'muted', text: 'Everything here is yours to edit. It is saved only on your devices.' }));

    // Season + main goal + measurable targets
    var pbox = h('div');
    function drawProgress() {
      pbox.textContent = '';
      var a = s.start && St.parseKey(s.start), b = s.end && St.parseKey(s.end);
      if (!a || !b || b <= a) { pbox.appendChild(h('p', { class: 'placeholder', text: 'Progress bar appears once start and end dates are set.' })); return; }
      var pct = Math.max(0, Math.min(100, (Date.now() - a) / (b - a) * 100)), left = Math.max(0, Math.ceil((b - Date.now()) / 86400000));
      pbox.appendChild(h('div', { class: 'bar' }, [h('i', { style: 'width:' + pct + '%' })]));
      pbox.appendChild(h('p', { class: 'muted', text: Math.round(pct) + '% of the season, ' + left + ' days left' }));
    }
    var seasonBox = h('div', {}, [U.field('Season start', s, 'start', 'date'), U.field('Season end', s, 'end', 'date')]);
    seasonBox.querySelectorAll('input').forEach(function (i) { i.addEventListener('input', drawProgress); });
    drawProgress();
    out.push(section('Season and main goal', true, [seasonBox, pbox,
      U.field('Main goal', g, 'title', 'text', 'Not set yet'), U.area('Why it matters', g, 'why'), U.field('Side goal', g, 'subGoal', 'text', 'Optional'),
      h('p', { class: 'muted', style: 'margin-top:12px', text: 'Three versions of each target. Aim for solid; the floor still counts as a good six months.' }),
      U.listEditor(g.targets, [{ key: 'name', label: 'Target' }, { key: 'floor', label: 'Floor' }, { key: 'solid', label: 'Solid' }, { key: 'stretch', label: 'Stretch' }, { key: 'current', label: 'Now' }],
        function () { return { id: St.uid(), name: '', floor: '', solid: '', stretch: '', current: '' }; }, 'Add target')]));

    // Habits (max 3)
    var hb = h('div');
    function drawHabits() {
      hb.textContent = '';
      hb.appendChild(h('p', { class: 'muted', text: 'Up to ' + S.MAX_HABITS + '. Each has a normal and a bad-day version, and both count fully.' }));
      state.habits.forEach(function (x) {
        hb.appendChild(h('div', { class: 'item' }, [U.field('Habit', x, 'name'), U.field('Normal version', x, 'normal'), U.field('Bad day version', x, 'badDay'),
          U.field('Days a week to hit', x, 'weeklyTarget', 'number', '5'), U.field('Likely slip, and what I will do', x, 'likelySlip'),
          h('button', { class: 'small danger', text: 'Remove habit', onclick: function () {
            if (!confirm('Remove this habit? Past check-ins stay in your data.')) return;
            state.habits = state.habits.filter(function (y) { return y !== x; }); persist(); drawHabits(); } })]));
      });
      hb.appendChild(h('button', { class: 'primary', style: 'margin-top:10px', text: 'Add habit', onclick: function () {
        if (state.habits.length >= S.MAX_HABITS) { toast('Three habits is the limit. Fewer habits means they stick. Remove one to add another.'); return; }
        state.habits.push({ id: St.uid(), name: '', normal: '', badDay: '', cadence: 'daily', weeklyTarget: 5, likelySlip: '', createdAt: St.dateKey() }); persist(); drawHabits(); } }));
    }
    drawHabits(); out.push(section('Habits', false, [hb]));

    // Week schedule
    out.push(section('Week schedule', false, [h('p', { class: 'muted', text: 'Classes, study blocks, training and Japanese. Day: Sun=0, Mon=1 ... Sat=6.' }),
      U.listEditor(state.schedule, [{ key: 'dow', label: 'Day', type: 'select', opts: DOW }, { key: 'start', label: 'Start', type: 'time' }, { key: 'end', label: 'End', type: 'time' },
        { key: 'label', label: 'What' }, { key: 'type', label: 'Type', type: 'select', opts: TYPES }],
        function () { return { id: St.uid(), dow: '1', start: '', end: '', label: '', type: 'class' }; }, 'Add block', function () { state.schedule.forEach(function (x) { x.dow = +x.dow; }); })]));

    // Training plan summary
    var tr = state.training;
    var trc = [U.field('Sessions a week', tr, 'weeklyTarget', 'number'), U.field('Warm up', tr, 'warmup'), U.field('Bad day version', tr, 'bad'), U.field('Pull-up solid target', tr, 'pullupGoal', 'number')];
    Object.keys(tr.sessions).sort().forEach(function (dw) {
      trc.push(h('h2', { style: 'margin-top:14px', text: DOW[+dw][1] + ' session' }));
      trc.push(U.listEditor(tr.sessions[dw], [{ key: 'name', label: 'Exercise' }, { key: 'sets', label: 'Sets', type: 'number' }, { key: 'low', label: 'Low reps or seconds', type: 'number' }, { key: 'high', label: 'Top', type: 'number' }, { key: 'unit', label: 'Unit', type: 'select', opts: [['reps', 'reps'], ['sec', 'seconds']] }],
        function () { return { id: St.uid(), name: '', sets: 3, low: 8, high: 12, unit: 'reps' }; }, 'Add exercise'));
    });
    out.push(section('Training plan', false, trc));

    // School
    var fore = h('p', { class: 'muted' });
    function drawForecast() { var f = L.gpaForecast(state); fore.textContent = f.any ? 'Forecast cumulative GPA: ' + f.gpa.toFixed(2) + (state.gpa.target ? ' (goal ' + state.gpa.target + ')' : '') : 'Enter expected grades to see a forecast.'; }
    drawForecast();
    var gp = h('div', {}, [h('div', { class: 'row' }, [U.field('Grade points so far', state.gpa, 'points', 'number'), U.field('Credits so far', state.gpa, 'credits', 'number'), U.field('GPA goal', state.gpa, 'target', 'number')])]);
    gp.querySelectorAll('input').forEach(function (i) { i.addEventListener('input', drawForecast); });
    var courses = U.listEditor(state.courses, [{ key: 'name', label: 'Course' }, { key: 'credits', label: 'Credits', type: 'number' }, { key: 'grade', label: 'Expected or final grade', type: 'select', opts: GRADES }],
      function () { return { id: St.uid(), name: '', credits: 3, grade: '' }; }, 'Add course', drawForecast);
    out.push(section('School and GPA', false, [gp, courses, fore,
      h('p', { class: 'muted', text: 'Protect the courses you are strongest in; leave room for one bad surprise. Office hours early.' })]));

    // Tasks
    out.push(section('Tasks and deadlines', false, [U.listEditor(state.tasks, [{ key: 'date', label: 'Date', type: 'date' }, { key: 'text', label: 'Task' }],
      function () { return { id: St.uid(), date: '', text: '', done: false }; }, 'Add task')]));

    // Sleep plan, cuts, checkpoints
    out.push(section('Sleep plan', false, [h('p', { class: 'muted', text: 'Each row starts on its date. Wake and bed are targets.' }),
      U.listEditor(state.sleepPlan, [{ key: 'from', label: 'From', type: 'date' }, { key: 'wake', label: 'Wake', type: 'time' }, { key: 'bed', label: 'In bed by', type: 'time' }],
        function () { return { from: '', wake: '', bed: '' }; }, 'Add step')]));
    out.push(section('Distractions to cut, one at a time', false, [U.listEditor(state.cuts, [{ key: 'from', label: 'Starting', type: 'date' }, { key: 'change', label: 'Change' }, { key: 'instead', label: 'Instead' }],
      function () { return { id: St.uid(), from: '', change: '', instead: '' }; }, 'Add cut')]));
    out.push(section('Checkpoints', false, [U.listEditor(state.checkpoints, [{ key: 'date', label: 'Date', type: 'date' }, { key: 'pullups', label: 'Strict pull-ups' }, { key: 'lsit', label: 'L-sit' }, { key: 'also', label: 'Also' }],
      function () { return { id: St.uid(), date: '', pullups: '', lsit: '', also: '' }; }, 'Add checkpoint')]));

    // Japanese + reminders
    var j = state.japanese;
    out.push(section('Japanese', false, [U.field('Link to my Japanese hub', j, 'hubUrl', 'text', 'https://...'), U.field('Lesson in progress', j, 'currentLesson', 'number'), U.field('Minutes a week', j, 'weeklyMinutes', 'number')]));
    var rr = state.reminderRules;
    out.push(section('Reminders', false, [h('p', { class: 'muted', text: 'At most ' + (rr.max || 3) + ' a day. Muted in class, before waking and after quiet time. Lower priority number goes first.' }),
      U.field('Most per day', rr, 'max', 'number'), U.field('Quiet after', rr, 'quietAfter', 'time'),
      U.listEditor(state.reminders, [{ key: 'label', label: 'Reminder' }, { key: 'time', label: 'Time', type: 'time' }, { key: 'days', label: 'Days (Sun=0)', type: 'days' }, { key: 'priority', label: 'Priority', type: 'number' }],
        function () { return { id: St.uid(), label: '', time: '', days: [], priority: 5 }; }, 'Add reminder')]));
    return out;
  }
  UI.screens.plan = render;
})();
