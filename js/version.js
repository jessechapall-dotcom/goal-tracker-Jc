/* Single source of truth for the app version. The service worker imports this file, so changing it makes every
 * phone fetch fresh files. Bump it on every shipped change (it is shown in Settings and in the "Updated" screen).
 * APP_NOTES: a few plain lines about what changed in this version. */
self.APP_VERSION = '17';
self.APP_NOTES = [
  'Closed-app reminders (after a one-time setup in Settings)',
  'Reminders now show even when the app is closed'
];
