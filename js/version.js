/* Single source of truth for the app version. The service worker imports this file, so changing it makes every
 * phone fetch fresh files. Bump it on every shipped change (it is shown in Settings and in the "Updated" screen).
 * APP_NOTES: a few plain lines about what changed in this version. */
self.APP_VERSION = '16';
self.APP_NOTES = [
  'Tab bar highlight glides to where you are',
  'Arrow keys, 1 to 5 and Ctrl+K quick actions',
  'Desktop sidebar, undo instead of pop-ups, swipe right to go back'
];
