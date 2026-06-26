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

// This host (RU) cannot reach FCM/Mozilla push services - its egress is filtered
// (only Let's Encrypt is reachable). So we do NOT send push here. Instead we
// enqueue "notify this user" and an external notifier on an open-egress host
// (hq) polls /api/push/pending, sends the actual push, and the queue is cleared.
// VAPID keys are env-pinned (VAPID_PUBLIC/PRIVATE) and shared with that notifier
// so the subscriptions it sends to match the public key clients subscribed with.

export function notifyUser(db: Db, userId: number): void {
  db.prepare("INSERT OR REPLACE INTO pending_push (user_id, created_at) VALUES (?, ?)").run(userId, Date.now());
}

// Drain the pending queue: return every subscription belonging to a queued user,
// then clear the queue. Called by the external notifier (authenticated).
export function takePending(db: Db): PushSub[] {
  const ids = (db.prepare("SELECT user_id FROM pending_push").all() as any[]).map(r => r.user_id);
  if (!ids.length) return [];
  const subs: PushSub[] = [];
  for (const id of ids) subs.push(...fetchSubscriptions(db, id));
  db.prepare("DELETE FROM pending_push").run();
  return subs;
}
