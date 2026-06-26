// Sotto push notifier. Runs on a host with open egress (hq). The Sotto server
// runs on a host whose egress is filtered and cannot reach FCM/Mozilla push
// services, so it only enqueues "notify user" events. This notifier polls the
// Sotto server's drain endpoint, then sends the actual Web Push from here.
//
// It sends a generic "New message" payload (no content, no sender) so the push
// provider never learns who is talking to whom. VAPID keys are shared with the
// Sotto server (same keypair) so subscriptions match the public key clients used.
//
// Env:
//   SOTTO_URL     e.g. https://sotto.my
//   RELAY_KEY     shared secret matching the server's PUSH_RELAY_KEY
//   VAPID_PUBLIC  VAPID public key  (same as server)
//   VAPID_PRIVATE VAPID private key (same as server)
//   VAPID_SUBJECT mailto: subject (optional)
//   POLL_MS       poll interval (default 5000)
// Run: node push-relay.js

const webpush = require("web-push");

const SOTTO_URL = (process.env.SOTTO_URL || "https://sotto.my").replace(/\/$/, "");
const RELAY_KEY = process.env.RELAY_KEY || "";
const POLL_MS = Number(process.env.POLL_MS || 5000);

webpush.setVapidDetails(
  process.env.VAPID_SUBJECT || "mailto:hello@sotto.my",
  process.env.VAPID_PUBLIC,
  process.env.VAPID_PRIVATE
);

const PAYLOAD = JSON.stringify({ title: "Sotto", body: "New message" });

async function tick() {
  try {
    const res = await fetch(`${SOTTO_URL}/api/push/pending`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-relay-key": RELAY_KEY },
      body: "{}"
    });
    if (!res.ok) return;
    const { subscriptions } = await res.json();
    if (!Array.isArray(subscriptions) || !subscriptions.length) return;
    for (const sub of subscriptions) {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, PAYLOAD);
      } catch (e) {
        // dead subscriptions (404/410) are dropped server-side on next failure;
        // nothing actionable here, just keep going.
      }
    }
    console.log(`[push] delivered ${subscriptions.length}`);
  } catch (e) {
    // server unreachable this round - try again next tick.
  }
}

console.log(`sotto push-notifier polling ${SOTTO_URL} every ${POLL_MS}ms`);
setInterval(tick, POLL_MS);
tick();
