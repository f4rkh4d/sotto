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
  `);
  migrate(db);
  return db;
}

// Add columns introduced after the first release to pre-existing databases.
function migrate(db: Db): void {
  const cols = new Set((db.prepare("PRAGMA table_info(messages)").all() as any[]).map(c => c.name));
  const add = (name: string, decl: string) => { if (!cols.has(name)) db.exec(`ALTER TABLE messages ADD COLUMN ${name} ${decl}`); };
  add("kind", "TEXT NOT NULL DEFAULT 'text'");
  add("key_cipher", "TEXT");
  add("key_nonce", "TEXT");
  add("mime", "TEXT");
  add("group_id", "TEXT");
  add("group_name", "TEXT");
}
