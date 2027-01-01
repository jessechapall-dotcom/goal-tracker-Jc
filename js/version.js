/* Single source of truth for the app version. The service worker imports this file, so changing it makes every
 * phone fetch fresh files. Bump it on every shipped change (it is shown in Settings and in the "Updated" screen).
 * APP_NOTES: a few plain lines about what changed in this version. */
self.APP_VERSION = '15';
self.APP_NOTES = [
  'Sync is live: changes show on your other device in seconds',
  'Works as a desktop app on your laptop',
  'Import JSON warns and backs up first when sync is connected'
];
