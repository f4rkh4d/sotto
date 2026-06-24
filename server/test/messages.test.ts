import { describe, it, expect } from "vitest";
import { openDb } from "../src/db.js";
import { registerUser } from "../src/auth.js";
import { storeMessage, fetchInbox, purgeExpired, ttlExpiresAt } from "../src/messages.js";

async function two(db: any) {
  const a = await registerUser(db, { username: "a", authKey: "x", publicKey: "p", encryptedPrivateKey: "e", nonce: "n" }, "s");
  const b = await registerUser(db, { username: "b", authKey: "y", publicKey: "p", encryptedPrivateKey: "e", nonce: "n" }, "s");
  return { a: a.userId, b: b.userId };
}

describe("messages", () => {
  it("stores and fetches ciphertext for the recipient", async () => {
    const db = openDb(":memory:");
    const { a, b } = await two(db);
    storeMessage(db, { id: "m1", senderId: a, recipientId: b, ciphertext: "ct", nonce: "nn", ttl: 0, createdAt: 100 });
    const inbox = fetchInbox(db, b);
    expect(inbox).toHaveLength(1);
    expect(inbox[0].ciphertext).toBe("ct");
  });

  it("purges expired messages", async () => {
    const db = openDb(":memory:");
    const { a, b } = await two(db);
    storeMessage(db, { id: "m2", senderId: a, recipientId: b, ciphertext: "ct", nonce: "nn", ttl: 0, createdAt: 0 });
    db.prepare("INSERT INTO messages (id,sender_id,recipient_id,ciphertext,nonce,ttl_expires_at,created_at) VALUES (?,?,?,?,?,?,?)")
      .run("m3", a, b, "ct", "nn", 50, 0);
    expect(purgeExpired(db, 100)).toBe(1);
    expect(fetchInbox(db, b)).toHaveLength(1);
  });

  it("ttlExpiresAt returns null for non-positive ttl", () => {
    expect(ttlExpiresAt(0, 1000)).toBeNull();
    expect(ttlExpiresAt(60, 1000)).toBe(1000 + 60_000);
  });
});
