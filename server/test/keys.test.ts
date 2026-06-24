import { describe, it, expect } from "vitest";
import { openDb } from "../src/db.js";
import { registerUser } from "../src/auth.js";
import { getPublicKey, getUserId, getUsername } from "../src/keys.js";

describe("keys", () => {
  it("serves a registered user's public key and id mapping", async () => {
    const db = openDb(":memory:");
    const { userId } = await registerUser(db, {
      username: "bob", authKey: "YQ==", publicKey: "Ym9icHVi", encryptedPrivateKey: "ZQ==", nonce: "bg=="
    }, "s");
    expect(getPublicKey(db, "bob")).toEqual({ username: "bob", publicKey: "Ym9icHVi" });
    expect(getUserId(db, "bob")).toBe(userId);
    expect(getUsername(db, userId)).toBe("bob");
    expect(getPublicKey(db, "ghost")).toBeNull();
  });
});
