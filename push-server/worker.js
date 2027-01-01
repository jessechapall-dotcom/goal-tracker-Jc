/*
 * STUB - NOT BUILT, NOT DEPLOYED, NOT USED BY THE APP YET.
 * Sketch of a Cloudflare Worker that would send scheduled Web Push reminders
 * so notifications can arrive while the app is closed. Comments only; no real keys.
 *
 * What is needed:
 * 1. A Cloudflare account and the Wrangler CLI (`wrangler init`, `wrangler deploy`).
 * 2. VAPID keys: generate one P-256 key pair (for example with `npx web-push generate-vapid-keys`
 *    run once on the laptop). Store the private key as a Worker secret
 *    (`wrangler secret put VAPID_PRIVATE_KEY`) and NEVER commit it. The public key goes in the app.
 * 3. A KV namespace (binding e.g. SUBSCRIPTIONS) to store each device's push subscription,
 *    plus the reminder times from the Schedule tab.
 * 4. A Cron Trigger in wrangler.toml (for example every minute) that checks which reminders
 *    are due and sends a push to each stored subscription.
 * 5. A Web Push library that works on Workers (or hand-written VAPID JWT signing with WebCrypto
 *    and RFC 8291 payload encryption). Apple's push service is used for iPhone subscriptions.
 *
 * App-side changes still to do:
 * - In js/app.js, after permission is granted, call
 *   registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: <VAPID public key> })
 *   and POST the subscription plus reminder times to this Worker.
 * - sw.js already has a 'push' event handler that shows the notification.
 *
 * iOS limits: Web Push only works for the app added to the Home Screen, iOS 16.4 or later,
 * and the user must grant permission from a tap.
 *
 * Endpoints this Worker would expose:
 *   POST /subscribe   { subscription, reminders: [{ time: "HH:MM", label, tz }] }  -> store in KV
 *   POST /unsubscribe { endpoint }                                                  -> delete from KV
 *   scheduled()       cron handler -> find due reminders -> send push
 */
export default {
  async fetch(request, env, ctx) {
    return new Response('Push server is a stub and not implemented yet.', { status: 501 });
  },
  async scheduled(event, env, ctx) {
    // TODO: see comments above.
  }
};
