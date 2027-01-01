# Goal Tracker (PWA skeleton)

A personal goal and habit tracker that installs on an iPhone Home Screen. Plain HTML, CSS and JavaScript: no build step, no npm, no accounts. All data stays on the device (localStorage) with JSON export/import.

This is a first skeleton. It ships with **empty data only**. Nothing about Jesse's real goals, habits or schedule is filled in; that waits for the goal intake. Every field is editable in the app.

## Host on GitHub Pages

1. Create a new GitHub repository (public, or private on a plan that allows Pages) and put the contents of this folder at the repo root (so `index.html` is at the top level).
2. Repo Settings, Pages, Source: "Deploy from a branch", Branch: `main`, folder `/ (root)`. Save.
3. After a minute the app is at `https://<username>.github.io/<repo>/`. HTTPS is required for the service worker and notifications, and Pages provides it.
4. All paths in the app are relative, so it works in a repo subfolder URL.

When you change any file, bump `CACHE_VERSION` in `sw.js` so installed copies pick up the update.

## Install on iPhone

1. Open the GitHub Pages URL in **Safari** (not another browser).
2. Tap the **Share** button.
3. Tap **Add to Home Screen**, then **Add**.
4. Open it from the new Home Screen icon. It runs fullscreen like an app.

## What works now

- Five tabs: Today, Goals, Schedule, Review, Settings.
- Today: 1 to 3 things for the day, habit check-in (normal or smaller bad-day version), an evening "one good moment" note, and a gentle nudge when a habit was missed yesterday (never-miss-two-days; there is no streak counter).
- Goals: season start/end dates with a progress bar, one main goal with soft / target / stretch dates, a sub goal, and up to 3 habits (friendly message at the cap).
- Schedule: editable time blocks with a reminder time each.
- Review: 15-minute weekly review prompts, one fun thing per week, one new thing per month.
- Light and dark theme, safe-area handling, offline use via the service worker.
- Backup: export and import everything as JSON (Settings).
- Reminders (limited, see below): request notification permission from a tap, and show a local test notification through the service worker.

## What is stubbed or not working

- **Scheduled reminders while the app is closed do not work.** They need a push server, which is not built. `push-server/worker.js` is a comments-only sketch of a Cloudflare Worker with VAPID, with no real keys.
- Reminder times on the Schedule tab are saved but nothing fires them yet.
- iOS only allows web notifications for an app added to the Home Screen, on iOS 16.4 or later. The Settings screen says this too.
- Data lives only on the device. Clearing Safari/website data or deleting the app erases it, so export now and then. There is no sync between iPhone and laptop yet (use export/import).
- Icons are simple generated placeholders.

## Files

- `index.html`, `styles.css`, `manifest.json`, `sw.js`
- `js/schema.js`: all data shapes and limits in one place (edit after the intake)
- `js/store.js`: storage, dates, export/import, missed-yesterday logic
- `js/app.js`: the screens
- `icons/`: 180px apple-touch icon, 192 and 512 icons
- `push-server/worker.js`: push stub

## Next steps

1. Run the goal intake, then fill in goal, habits, schedule and season dates in the app (or adjust `schema.js` if the shape needs to change).
2. Decide whether real background reminders are worth it; if so, build the push server (keys, KV, cron) and add the subscribe call in `app.js`.
3. Optional: sync between iPhone and laptop, history/trends view, nicer icons.

## Local testing

```
python3 -m http.server 8000 --directory /path/to/goal-tracker-app
```

Open http://localhost:8000 (service workers work on localhost).
