import webpush from "web-push";
import type { Db } from "./db.js";

// Web Push for background notifications (recipient offline / tab closed). To keep
// the social graph off the push provider, payloads are generic ("New message") -
// no sender handle, no content. The browser shows a local notification; the app
// fetches the real, still-encrypted message when it next connects.

export interface PushSub {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

let configured = false;

// VAPID keys persist in the meta table so they survive restarts without manual
// .env setup. In production they can be pinned via VAPID_PUBLIC/VAPID_PRIVATE.
export function getVapid(db: Db): { publicKey: string; privateKey: string } {
  const envPub = process.env.VAPID_PUBLIC, envPriv = process.env.VAPID_PRIVATE;
  if (envPub && envPriv) return { publicKey: envPub, privateKey: envPriv };
  const get = (k: string) => (db.prepare("SELECT value FROM meta WHERE key = ?").get(k) as any)?.value as string | undefined;
  let pub = get("vapid_public"), priv = get("vapid_private");
  if (!pub || !priv) {
    const keys = webpush.generateVAPIDKeys();
    pub = keys.publicKey; priv = keys.privateKey;
    const put = db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)");
    put.run("vapid_public", pub); put.run("vapid_private", priv);
  }
  return { publicKey: pub, privateKey: priv };
}

function ensureConfigured(db: Db): void {
  if (configured) return;
  const { publicKey, privateKey } = getVapid(db);
  const subject = process.env.VAPID_SUBJECT ?? "mailto:hello@sotto.chat";
  webpush.setVapidDetails(subject, publicKey, privateKey);
  configured = true;
}

export function saveSubscription(db: Db, userId: number, sub: PushSub): void {
  db.prepare(`INSERT OR REPLACE INTO push_subscriptions (endpoint, user_id, p256dh, auth, created_at)
              VALUES (?, ?, ?, ?, ?)`)
    .run(sub.endpoint, userId, sub.keys.p256dh, sub.keys.auth, Date.now());
}

export function deleteSubscription(db: Db, endpoint: string): void {
  db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").run(endpoint);
}

export function fetchSubscriptions(db: Db, userId: number): PushSub[] {
  const rows = db.prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?").all(userId) as any[];
  return rows.map(r => ({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }));
}

// Fire-and-forget a generic notification to every device the user registered.
// If PUSH_RELAY_URL is set, the encrypted request is built locally (all crypto
// stays here) and forwarded through a relay with open egress - the host this
// runs on (RU) cannot reach FCM/Mozilla push services directly. The relay only
// sees an already-encrypted, VAPID-signed blob; never plaintext or private keys.
export async function notifyUser(db: Db, userId: number): Promise<void> {
  ensureConfigured(db);
  const payload = JSON.stringify({ title: "Sotto", body: "New message" });
  const relay = process.env.PUSH_RELAY_URL;
  const relayKey = process.env.PUSH_RELAY_KEY;
  for (const sub of fetchSubscriptions(db, userId)) {
    try {
      if (relay) {
        const d = webpush.generateRequestDetails({ endpoint: sub.endpoint, keys: sub.keys }, payload);
        const res = await fetch(relay, {
          method: "POST",
          headers: { "content-type": "application/json", ...(relayKey ? { "x-relay-key": relayKey } : {}) },
          body: JSON.stringify({ endpoint: d.endpoint, method: d.method, headers: d.headers, body: Buffer.from(d.body as Buffer).toString("base64") })
        });
        if (res.status === 404 || res.status === 410) deleteSubscription(db, sub.endpoint);
      } else {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, payload);
      }
    } catch (e: any) {
      // 404/410 mean the subscription is dead - drop it.
      if (e?.statusCode === 404 || e?.statusCode === 410) deleteSubscription(db, sub.endpoint);
    }
  }
}
