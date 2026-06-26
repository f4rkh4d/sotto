import type { Db } from "./db.js";

export interface StoredMessage {
  id: string; senderId: number; recipientId: number;
  kind: "text" | "image" | "voice" | "video" | "file";
  ciphertext: string; nonce: string;
  keyCipher: string | null; keyNonce: string | null; mime: string | null; duration: number | null;
  groupId: string | null; groupName: string | null; replyToId: string | null;
  ttlExpiresAt: number | null; createdAt: number;
}

export interface StoreInput {
  id: string; senderId: number; recipientId: number;
  kind?: "text" | "image" | "voice" | "video" | "file";
  ciphertext: string; nonce: string;
  keyCipher?: string | null; keyNonce?: string | null; mime?: string | null; duration?: number | null;
  groupId?: string | null; groupName?: string | null; replyToId?: string | null;
  ttl: number; createdAt: number;
}

export function ttlExpiresAt(ttlSeconds: number, now: number): number | null {
  return ttlSeconds > 0 ? now + ttlSeconds * 1000 : null;
}

export function storeMessage(db: Db, m: StoreInput): void {
  const exp = ttlExpiresAt(m.ttl, m.createdAt);
  db.prepare(`INSERT INTO messages
    (id,sender_id,recipient_id,kind,ciphertext,nonce,key_cipher,key_nonce,mime,duration,group_id,group_name,reply_to_id,ttl_expires_at,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(m.id, m.senderId, m.recipientId, m.kind ?? "text", m.ciphertext, m.nonce,
      m.keyCipher ?? null, m.keyNonce ?? null, m.mime ?? null, m.duration ?? null,
      m.groupId ?? null, m.groupName ?? null, m.replyToId ?? null, exp, m.createdAt);
}

export function fetchInbox(db: Db, recipientId: number): StoredMessage[] {
  const rows = db.prepare(`SELECT * FROM messages WHERE recipient_id = ? ORDER BY created_at ASC`)
    .all(recipientId) as any[];
  return rows.map(r => ({
    id: r.id, senderId: r.sender_id, recipientId: r.recipient_id, kind: r.kind,
    ciphertext: r.ciphertext, nonce: r.nonce,
    keyCipher: r.key_cipher, keyNonce: r.key_nonce, mime: r.mime, duration: r.duration,
    groupId: r.group_id, groupName: r.group_name, replyToId: r.reply_to_id,
    ttlExpiresAt: r.ttl_expires_at, createdAt: r.created_at
  }));
}

export function deleteMessage(db: Db, id: string): void {
  db.prepare("DELETE FROM messages WHERE id = ?").run(id);
}

export function purgeExpired(db: Db, now: number): number {
  return db.prepare("DELETE FROM messages WHERE ttl_expires_at IS NOT NULL AND ttl_expires_at <= ?")
    .run(now).changes;
}

// --- group invites (delivered when an offline member reconnects) ---

export function storeInvite(db: Db, i: { groupId: string; memberId: number; name: string; members: string[]; createdAt: number }): void {
  db.prepare(`INSERT OR REPLACE INTO group_invites (group_id,member_id,name,members_json,created_at) VALUES (?,?,?,?,?)`)
    .run(i.groupId, i.memberId, i.name, JSON.stringify(i.members), i.createdAt);
}

export function fetchInvites(db: Db, memberId: number): Array<{ groupId: string; name: string; members: string[] }> {
  const rows = db.prepare(`SELECT * FROM group_invites WHERE member_id = ?`).all(memberId) as any[];
  return rows.map(r => ({ groupId: r.group_id, name: r.name, members: JSON.parse(r.members_json) }));
}

export function clearInvites(db: Db, memberId: number): void {
  db.prepare("DELETE FROM group_invites WHERE member_id = ?").run(memberId);
}

// Request-accept signals for a sender who was offline when their request was
// accepted. Flushed when the sender reconnects so their pending banner clears.
export function storeAccept(db: Db, fromId: number, toId: number): void {
  db.prepare("INSERT OR REPLACE INTO pending_accepts (from_id, to_id, created_at) VALUES (?,?,?)")
    .run(fromId, toId, Date.now());
}
// Returns the ids of users who accepted `targetId`'s requests while it was offline.
export function fetchAccepts(db: Db, targetId: number): number[] {
  const rows = db.prepare("SELECT from_id FROM pending_accepts WHERE to_id = ?").all(targetId) as any[];
  return rows.map(r => r.from_id);
}
export function clearAccepts(db: Db, targetId: number): void {
  db.prepare("DELETE FROM pending_accepts WHERE to_id = ?").run(targetId);
}
