/* Single source of truth for the app version. The service worker imports this file, so changing it makes every
 * phone fetch fresh files. Bump it on every shipped change (it is also shown in Settings). */
self.APP_VERSION = '11';
