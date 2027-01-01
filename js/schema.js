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
    VERSION: 1,
    MAX_HABITS: 3,
    MAX_DAY_THINGS: 3,
    // Prompts for the 15-minute weekly review. Edit freely.
    REVIEW_PROMPTS: [
      'What moved the main goal forward this week?',
      'What got in the way, and what is one small fix?',
      'What is the one thing to focus on next week?'
    ],
    emptyState: function () {
      return {
        version: 1,
        season: { start: '', end: '' },
        goal: { title: '', why: '', softDate: '', targetDate: '', stretchDate: '', subGoal: '' },
        habits: [],
        schedule: [],
        funThings: [],
        newThings: [],
        reviews: {},
        days: {},
        settings: { remindersAsked: false }
      };
    }
  };
  window.Schema = Schema;
})();
