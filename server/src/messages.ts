import type { Db } from "./db.js";

export interface StoredMessage {
  id: string; senderId: number; recipientId: number;
  ciphertext: string; nonce: string; ttlExpiresAt: number | null; createdAt: number;
}

export function ttlExpiresAt(ttlSeconds: number, now: number): number | null {
  return ttlSeconds > 0 ? now + ttlSeconds * 1000 : null;
}

export function storeMessage(db: Db, m: {
  id: string; senderId: number; recipientId: number;
  ciphertext: string; nonce: string; ttl: number; createdAt: number;
}): void {
  const exp = ttlExpiresAt(m.ttl, m.createdAt);
  db.prepare(`INSERT INTO messages (id,sender_id,recipient_id,ciphertext,nonce,ttl_expires_at,created_at)
              VALUES (?,?,?,?,?,?,?)`)
    .run(m.id, m.senderId, m.recipientId, m.ciphertext, m.nonce, exp, m.createdAt);
}

export function fetchInbox(db: Db, recipientId: number): StoredMessage[] {
  const rows = db.prepare(`SELECT * FROM messages WHERE recipient_id = ? ORDER BY created_at ASC`)
    .all(recipientId) as any[];
  return rows.map(r => ({
    id: r.id, senderId: r.sender_id, recipientId: r.recipient_id,
    ciphertext: r.ciphertext, nonce: r.nonce, ttlExpiresAt: r.ttl_expires_at, createdAt: r.created_at
  }));
}

export function deleteMessage(db: Db, id: string): void {
  db.prepare("DELETE FROM messages WHERE id = ?").run(id);
}

export function purgeExpired(db: Db, now: number): number {
  return db.prepare("DELETE FROM messages WHERE ttl_expires_at IS NOT NULL AND ttl_expires_at <= ?")
    .run(now).changes;
}
