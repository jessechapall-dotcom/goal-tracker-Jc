/* logic.js - pure calculations (no DOM). Everything here reads the state object passed in. */
(function () {
  var St = window.Store;
  function dk(d) { return St.dateKey(d); }
  function dow(key) { return St.parseKey(key).getDay(); }            // Sunday = 0
  function mins(t) { if (!t) return null; var p = t.split(':'); return (+p[0]) * 60 + (+p[1]); }
  function fmt(t) { if (!t) return ''; var p = t.split(':'), h = +p[0], m = p[1]; return ((h + 11) % 12 + 1) + ':' + m + (h < 12 ? ' AM' : ' PM'); }
  function weekStart(d) { d = d || new Date(); var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); var k = (x.getDay() + 6) % 7; x.setDate(x.getDate() - k); return x; } // Monday
  function weekDays(d) { var s = weekStart(d), out = []; for (var i = 0; i < 7; i++) out.push(dk(St.addDays(s, i))); return out; }

  // ---- sleep plan: which wake/bed target applies on a date ----
  function sleepTarget(state, key) {
    var best = null;
    state.sleepPlan.forEach(function (s) { if (s.from && s.from <= key && (!best || s.from > best.from)) best = s; });
    if (!best) return null;
    var d = dow(key), wake = best.wake, bed = best.bed;
    var o = best.overrides && best.overrides[d];                 // e.g. { "5": { "wake": "07:00" } }, kept in data, not code
    if (o) { wake = o.wake || wake; bed = o.bed || bed; }
    return { wake: wake, bed: bed, step: best };
  }

  // ---- training ----
  function sessionFor(state, key) {
    var t = state.training, d = dow(key), list = t.sessions[String(d)] || t.sessions[d];
    var kind = (t.mainDays || []).indexOf(d) >= 0 ? 'main' : ((t.backupDays || []).indexOf(d) >= 0 ? 'backup' : 'rest');
    // Backup days reuse the session of the closest earlier main day that has not been done yet this week.
    if (!list && kind === 'backup') {
      var wk = weekDays(St.parseKey(key));
      for (var i = wk.indexOf(key) - 1; i >= 0; i--) {
        var dd = dow(wk[i]);
        if ((t.mainDays || []).indexOf(dd) >= 0 && !(state.days[wk[i]] && state.days[wk[i]].workout && state.days[wk[i]].workout.done)) { list = t.sessions[String(dd)]; break; }
      }
      if (!list) list = t.sessions[String((t.mainDays || [])[0])];
    }
    return { kind: kind, exercises: list || [] };
  }
  function workoutDone(state, key) { var w = state.days[key] && state.days[key].workout; return !!(w && w.done); }
  function sessionsThisWeek(state, d) { return weekDays(d).filter(function (k) { return workoutDone(state, k); }).length; }
  // Most recent logged sets for one exercise before (or on) a date.
  function lastLog(state, exId, beforeKey) {
    var keys = Object.keys(state.days).sort().reverse();
    for (var i = 0; i < keys.length; i++) {
      if (beforeKey && keys[i] >= beforeKey) continue;
      var w = state.days[keys[i]].workout;
      if (w && w.ex && w.ex[exId] && w.ex[exId].sets && w.ex[exId].sets.length) return { date: keys[i], sets: w.ex[exId].sets, load: w.ex[exId].load || '' };
    }
    return null;
  }
  // "When every set hits the top number, add a little weight."
  function progression(ex, last) {
    if (!last || !ex.high) return '';
    var allTop = last.sets.length >= (ex.sets || 1) && last.sets.every(function (n) { return +n >= +ex.high; });
    if (!allTop) return '';
    return ex.unit === 'sec' ? 'Every set hit the top. Try a few more seconds, or a harder version.' : 'Every set hit ' + ex.high + '. Add a little weight or use a lighter band next time.';
  }
  function lastTwoFeel(state) {
    var keys = Object.keys(state.days).filter(function (k) { return state.days[k].workout && state.days[k].workout.done && state.days[k].workout.feel; }).sort().reverse();
    return keys.slice(0, 2).map(function (k) { return state.days[k].workout.feel; });
  }

  // ---- habits ----
  function habitDone(state, h, key) { var r = state.days[key] && state.days[key].habits && state.days[key].habits[h.id]; return r || ''; }
  function habitWeekCount(state, h, d) { return weekDays(d).filter(function (k) { return habitDone(state, h, k); }).length; }
  function passUsed(state, h, d) { return weekDays(d).some(function (k) { return habitDone(state, h, k) === 'pass'; }); }
  function habitMissedYesterday(state, h) {
    var yk = dk(St.addDays(new Date(), -1));
    if (h.createdAt && h.createdAt > yk) return false;
    if ((h.cadence || 'daily') !== 'daily') return false;
    return !habitDone(state, h, yk);
  }
  // Is the week slipping? (needed check-ins exceed the days left)
  function behind(state, h, target, count, d) {
    var left = 7 - ((d || new Date()).getDay() + 6) % 7; // days left including today
    return target - count > left - 1;
  }
  // A week is "on track" when at least 3 of the 4 weekly targets are met (3 habits + training).
  function weekStatus(state, d) {
    var items = state.habits.map(function (h) { return { name: h.name, target: h.weeklyTarget || 5, count: habitWeekCount(state, h, d) }; });
    if (state.training.weeklyTarget) items.push({ name: 'Training', target: state.training.weeklyTarget, count: sessionsThisWeek(state, d) });
    var met = items.filter(function (i) { return i.count >= i.target; }).length;
    var need = Math.max(1, Math.ceil(items.length * 0.75));
    return { items: items, met: met, need: need, onTrack: items.length > 0 && met >= need };
  }
  function weeksOnTrack(state) {
    var start = state.season.start ? St.parseKey(state.season.start) : null, first = start || St.parseKey(state.settings.startedOn || dk());
    var w = weekStart(first), now = weekStart(new Date()), n = 0, total = 0;
    while (w < now) { total++; if (weekStatus(state, w).onTrack) n++; w = St.addDays(w, 7); }
    return { onTrack: n, done: total };
  }
  function anyActivity(state, key) {
    var d = state.days[key]; if (!d) return false;
    return Object.keys(d.habits || {}).length > 0 || !!(d.workout && d.workout.done) || (d.things || []).some(function (t) { return t.done; });
  }
  function daysSinceActivity(state) {
    for (var i = 1; i < 60; i++) if (anyActivity(state, dk(St.addDays(new Date(), -i)))) return i;
    return 60;
  }

  // ---- strength score (0-100): pull-ups vs. the "solid" target, L-sit ladder step vs. its top ----
  function bestPullups(state) { return state.skillTests.reduce(function (m, t) { return Math.max(m, +t.pullups || 0); }, 0); }
  function ladderLevel(state) {
    var L = state.training.ladder || [], best = -1;
    state.skillTests.forEach(function (t) { var i = L.indexOf(t.lsit); if (i > best) best = i; });
    return best;
  }
  function strengthScore(state) {
    var parts = [], g = state.training.pullupGoal, L = state.training.ladder || [];
    if (g) parts.push(Math.min(1, bestPullups(state) / g));
    if (L.length) parts.push((ladderLevel(state) + 1) / L.length);
    if (!parts.length) return null;
    return Math.round(parts.reduce(function (a, b) { return a + b; }, 0) / parts.length * 100);
  }

  // ---- grades ----
  function gpaForecast(state, overrides) {
    var gp = Schema.GRADE_POINTS, pts = +state.gpa.points || 0, cr = +state.gpa.credits || 0, any = false;
    state.courses.forEach(function (c) {
      var g = (overrides && overrides[c.id]) || c.grade;
      if (g && gp[g] !== undefined && +c.credits) { pts += gp[g] * c.credits; cr += +c.credits; any = true; }
    });
    return cr ? { gpa: pts / cr, any: any } : { gpa: 0, any: false };
  }

  // ---- reminders: at most N a day, quiet hours, silent in class, plus one nudge if behind ----
  function remindersForDay(state, key) {
    var r = state.reminderRules, d = dow(key), tgt = sleepTarget(state, key);
    var quietBefore = mins(tgt ? tgt.wake : r.quietBefore) + 30, quietAfter = mins(r.quietAfter);
    var inClass = function (t) {
      return r.silentInClass && (!window.Adapt || Adapt.classDay(state, key)) && state.schedule.some(function (s) { return s.type === 'class' && +s.dow === d && mins(s.start) <= t && t < mins(s.end || '00:00') ; });
    };
    var list = state.reminders.filter(function (x) { return (x.days || []).indexOf(d) >= 0; })
      .sort(function (a, b) { return (a.priority || 5) - (b.priority || 5); }).slice(0, r.max || 3);
    var out = list.map(function (x) {
      var t = mins(x.time), why = t < quietBefore ? 'before wake-up window' : (t >= quietAfter ? 'after quiet time' : (inClass(t) ? 'during class' : ''));
      if (!why && /study/i.test(x.label || '') && window.Adapt && !Adapt.classDay(state, key)) why = 'no classes today';
      return { id: x.id, label: x.label, time: x.time, body: x.body || '', muted: why };
    });
    return out.sort(function (a, b) { return mins(a.time) - mins(b.time); });
  }

  window.Logic = {
    dow: dow, mins: mins, fmt: fmt, weekStart: weekStart, weekDays: weekDays, sleepTarget: sleepTarget,
    sessionFor: sessionFor, workoutDone: workoutDone, sessionsThisWeek: sessionsThisWeek, lastLog: lastLog, progression: progression, lastTwoFeel: lastTwoFeel,
    habitDone: habitDone, habitWeekCount: habitWeekCount, passUsed: passUsed, habitMissedYesterday: habitMissedYesterday, behind: behind,
    weekStatus: weekStatus, weeksOnTrack: weeksOnTrack, daysSinceActivity: daysSinceActivity,
    bestPullups: bestPullups, ladderLevel: ladderLevel, strengthScore: strengthScore, gpaForecast: gpaForecast, remindersForDay: remindersForDay
  };
})();
