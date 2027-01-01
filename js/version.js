/* Single source of truth for the app version. The service worker imports this file, so changing it makes every
 * phone fetch fresh files. Bump it on every shipped change (it is shown in Settings and in the "Updated" screen).
 * APP_NOTES: a few plain lines about what changed in this version. */
self.APP_VERSION = '13';
self.APP_NOTES = [
  'Syncing between your devices is automatic',
  'Apple-style design: text size, contrast and titles',
  'Updates now show up by themselves'
];
