/*
 * schema.js - ALL data shapes and app constants live here.
 * After Jesse's goal intake, change defaults/limits here (and the forms in app.js if fields change).
 * Everything user-specific is empty on purpose: nothing below is Jesse's real goal or schedule.
 *
 * State shape (stored as one JSON blob in localStorage key STORAGE_KEY):
 * {
 *   version: 1,
 *   season:   { start: "YYYY-MM-DD" | "", end: "YYYY-MM-DD" | "" },
 *   goal:     { title, why, softDate, targetDate, stretchDate, subGoal },   // dates "YYYY-MM-DD" or ""
 *   habits:   [ { id, name, normal, badDay, createdAt } ],                   // max MAX_HABITS
 *   schedule: [ { id, time: "HH:MM", label, reminder: "HH:MM" | "" } ],
 *   funThings:[ { id, week: "YYYY-Www", text, done } ],                      // weekly fun thing
 *   newThings:[ { id, month: "YYYY-MM", text, done } ],                      // monthly new thing
 *   reviews:  { "YYYY-Www": { answers: { [promptIndex]: text } } },          // 15-minute weekly review
 *   days: {
 *     "YYYY-MM-DD": {
 *       things:  [ { id, text, done } ],                 // max MAX_DAY_THINGS
 *       habits:  { [habitId]: "normal" | "badDay" },     // absent = not done
 *       goodMoment: "text"
 *     }
 *   },
 *   settings: { remindersAsked: boolean }
 * }
 */
(function () {
  var Schema = {
    STORAGE_KEY: 'goalTracker.v1',
    VERSION: 2,
    MAX_HABITS: 3,
    MAX_DAY_THINGS: 3,
    // Prompts for the 15-minute weekly review. Edit freely.
    REVIEW_PROMPTS: [
      'What moved the main goal forward this week?',
      'What got in the way, and what is one small fix?',
      'What is the one thing to focus on next week?'
    ],
    // Grade points for the GPA forecast (standard 4.0 scale with plus/minus).
    GRADE_POINTS: { 'A+': 4, 'A': 4, 'A-': 3.7, 'B+': 3.3, 'B': 3, 'B-': 2.7, 'C+': 2.3, 'C': 2, 'C-': 1.7, 'D': 1, 'F': 0 },
    emptyState: function () {
      return {
        version: 2,
        season: { start: '', end: '' },
        // goal.targets: [{ id, name, unit, floor, solid, stretch, current }]
        goal: { title: '', why: '', softDate: '', targetDate: '', stretchDate: '', subGoal: '', targets: [] },
        // habit: { id, name, normal, badDay, cadence, weeklyTarget, likelySlip, createdAt }
        habits: [],
        // schedule item: { id, dow (0-6, Sun=0), start 'HH:MM', end 'HH:MM', label, type: class|study|train|japanese|other }
        schedule: [],
        // training: { weeklyTarget, mainDays:[1,3,5], backupDays:[4,6], bad: 'text',
        //   sessions: { '1': [{ id, name, sets, low, high, unit:'reps'|'sec', note }] }, ladder: ['Tucked 5s', ...] }
        training: { weeklyTarget: 3, mainDays: [], backupDays: [], bad: '', sessions: {}, ladder: [], pullupGoal: 0 },
        sleepPlan: [],        // [{ from:'YYYY-MM-DD', wake:'07:30', bed:'23:30' }]
        courses: [],          // [{ id, name, credits, grade:'' (expected or final) }]
        gpa: { points: 0, credits: 0, target: 0 },
        tasks: [],            // [{ id, date:'YYYY-MM-DD' or '', text, done }]
        cuts: [],             // [{ id, from, change, instead }]
        checkpoints: [],      // [{ id, date, pullups, lsit, also }]
        japanese: { hubUrl: '', lessonsDone: [], currentLesson: 1, weeklyMinutes: 0 },
        reminders: [],        // [{ id, label, time:'HH:MM', days:[1,3,5], body, priority }]
        reminderRules: { max: 3, quietAfter: '21:00', quietBefore: '08:00', silentInClass: true },
        // adapt: season/place/weather rules. places/askPlace/rules/classDates/activities come from the plan file;
        // towns and placeOverride are entered in the app and stay in private data.
        adapt: { places: [], askPlace: [], rules: {}, classDates: null, activities: [],
                 towns: { home: { name: '', lat: '', lon: '' }, school: { name: '', lat: '', lon: '' } }, placeOverride: {} },
        funThings: [],
        newThings: [],
        reviews: {},
        // days[key]: { things, habits:{id:'normal'|'badDay'|'pass'}, goodMoment, wake, bed, jpMinutes, recap,
        //   workout:{ done, feel, ex:{ exId:{ sets:[n], load:'' } } }, miss:{habitId:reason}, imported:{ phone:{app:min}, web:{site:min}, steps, sleepMin, restingHr, at } (see phone.js) }
        days: {},
        weights: {},          // { 'YYYY-MM-DD': number }
        skillTests: [],       // [{ date, pullups, lsit:'ladder step text' }]
        settings: { remindersAsked: false, theme: 'auto', accent: 'seal', startedOn: '', phoneSeen: '' }
      };
    }
  };
  window.Schema = Schema;
})();
