/* Single source of truth for the app version. The service worker imports this file, so changing it makes every
 * phone fetch fresh files. Bump it on every shipped change (it is shown in Settings and in the "Updated" screen).
 * APP_NOTES: a few plain lines about what changed in this version. */
self.APP_VERSION = '18';
self.APP_NOTES = [
  'Today is now a compact dashboard: the whole day at a glance',
  'Details open on demand; fewer, smaller boxes',
  'Reminder setup accepts the worker address as typed'
];
