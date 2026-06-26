import Database from "better-sqlite3";

export type Db = Database.Database;

export function openDb(path: string): Db {
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      auth_hash TEXT NOT NULL,
      gen_style TEXT,
      gen_accent INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS keys (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      public_key TEXT NOT NULL,
      encrypted_private_key TEXT NOT NULL,
      nonce TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL DEFAULT 'text',
      ciphertext TEXT NOT NULL,
      nonce TEXT NOT NULL,
      key_cipher TEXT,
      key_nonce TEXT,
      mime TEXT,
      group_id TEXT,
      group_name TEXT,
      reply_to_id TEXT,
      duration INTEGER,
      ttl_expires_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_msg_recipient ON messages(recipient_id, created_at);
    CREATE TABLE IF NOT EXISTS group_invites (
      group_id TEXT NOT NULL,
      member_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      members_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (group_id, member_id)
    );
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pending_accepts (
      from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (from_id, to_id)
    );
    CREATE TABLE IF NOT EXISTS pending_push (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions(user_id);
  `);
  migrate(db);
  return db;
}

// Add columns introduced after the first release to pre-existing databases.
function migrate(db: Db): void {
  const mcols = new Set((db.prepare("PRAGMA table_info(messages)").all() as any[]).map(c => c.name));
  const addMsg = (name: string, decl: string) => { if (!mcols.has(name)) db.exec(`ALTER TABLE messages ADD COLUMN ${name} ${decl}`); };
  addMsg("kind", "TEXT NOT NULL DEFAULT 'text'");
  addMsg("key_cipher", "TEXT");
  addMsg("key_nonce", "TEXT");
  addMsg("mime", "TEXT");
  addMsg("group_id", "TEXT");
  addMsg("group_name", "TEXT");
  addMsg("reply_to_id", "TEXT");
  addMsg("duration", "INTEGER");
  const ucols = new Set((db.prepare("PRAGMA table_info(users)").all() as any[]).map(c => c.name));
  const addUser = (name: string, decl: string) => { if (!ucols.has(name)) db.exec(`ALTER TABLE users ADD COLUMN ${name} ${decl}`); };
  addUser("gen_style", "TEXT");
  addUser("gen_accent", "INTEGER");

  // Usernames are case-insensitive now. Lowercase any legacy mixed-case rows so
  // contact lookup (which queries lowercased) finds them. Skip a row if its
  // lowercased form would collide with an existing account.
  const mixed = db.prepare("SELECT id, username FROM users WHERE username != lower(username)").all() as { id: number; username: string }[];
  const exists = db.prepare("SELECT 1 FROM users WHERE username = ? AND id != ?");
  const relabel = db.prepare("UPDATE users SET username = ? WHERE id = ?");
  for (const u of mixed) {
    const low = u.username.toLowerCase();
    if (!exists.get(low, u.id)) relabel.run(low, u.id);
  }
}
