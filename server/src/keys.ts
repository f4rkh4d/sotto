import type { Db } from "./db.js";

// Usernames are case-insensitive: stored and looked up lowercased so "Evdokim"
// and "evdokim" resolve to the same account.
export function normUser(username: string): string {
  return username.trim().toLowerCase();
}

export function getPublicKey(db: Db, username: string) {
  const row = db.prepare(`
    SELECT u.username, u.gen_style, u.gen_accent, k.public_key
    FROM users u JOIN keys k ON k.user_id = u.id WHERE u.username = ?
  `).get(normUser(username)) as any;
  return row ? {
    username: row.username, publicKey: row.public_key,
    genStyle: row.gen_style ?? undefined, genAccent: row.gen_accent ?? undefined
  } : null;
}

export function setProfile(db: Db, userId: number, genStyle: string, genAccent: number): void {
  db.prepare("UPDATE users SET gen_style = ?, gen_accent = ? WHERE id = ?").run(genStyle, genAccent, userId);
}
export function getUserId(db: Db, username: string): number | null {
  const row = db.prepare("SELECT id FROM users WHERE username = ?").get(normUser(username)) as any;
  return row ? row.id : null;
}
export function getUsername(db: Db, userId: number): string | null {
  const row = db.prepare("SELECT username FROM users WHERE id = ?").get(userId) as any;
  return row ? row.username : null;
}
