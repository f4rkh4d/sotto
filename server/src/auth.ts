import { hash, verify } from "@node-rs/argon2";
import jwt from "jsonwebtoken";
import type { Db } from "./db.js";
import { normUser } from "./keys.js";
import type { RegisterBody, LoginBody, LoginResult } from "../../shared/types.js";

export function issueJwt(userId: number, secret: string): string {
  return jwt.sign({ userId }, secret, { expiresIn: "30d" });
}
export function verifyJwt(token: string, secret: string): { userId: number } {
  const p = jwt.verify(token, secret) as { userId: number };
  return { userId: p.userId };
}

export async function registerUser(db: Db, body: RegisterBody, secret: string) {
  const authHash = await hash(body.authKey);
  const now = Date.now();
  const tx = db.transaction(() => {
    const info = db.prepare("INSERT INTO users (username, auth_hash, created_at) VALUES (?,?,?)")
      .run(normUser(body.username), authHash, now);
    const userId = Number(info.lastInsertRowid);
    db.prepare("INSERT INTO keys (user_id, public_key, encrypted_private_key, nonce) VALUES (?,?,?,?)")
      .run(userId, body.publicKey, body.encryptedPrivateKey, body.nonce);
    return userId;
  });
  let userId: number;
  try { userId = tx(); }
  catch { throw new Error("username taken"); }
  return { userId, jwt: issueJwt(userId, secret) };
}

export async function loginUser(db: Db, body: LoginBody, secret: string): Promise<LoginResult> {
  const row = db.prepare(`
    SELECT u.id, u.auth_hash, k.encrypted_private_key, k.nonce
    FROM users u JOIN keys k ON k.user_id = u.id WHERE u.username = ?
  `).get(normUser(body.username)) as any;
  if (!row) throw new Error("invalid credentials");
  const ok = await verify(row.auth_hash, body.authKey);
  if (!ok) throw new Error("invalid credentials");
  return { jwt: issueJwt(row.id, secret), encryptedPrivateKey: row.encrypted_private_key, nonce: row.nonce };
}
