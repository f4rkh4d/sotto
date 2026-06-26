import { describe, it, expect } from "vitest";
import { openDb } from "../src/db.js";
import { registerUser, loginUser, verifyJwt } from "../src/auth.js";
import { getUserId, getPublicKey } from "../src/keys.js";

const SECRET = "test-secret";
const base = {
  username: "alice", authKey: "YXV0aGtleQ==",
  publicKey: "cHVi", encryptedPrivateKey: "ZW5j", nonce: "bm9uY2U="
};

describe("auth", () => {
  it("registers then logs in, returning the key blob", async () => {
    const db = openDb(":memory:");
    const reg = await registerUser(db, base, SECRET);
    expect(verifyJwt(reg.jwt, SECRET).userId).toBe(reg.userId);
    const res = await loginUser(db, { username: "alice", authKey: base.authKey }, SECRET);
    expect(res.encryptedPrivateKey).toBe("ZW5j");
    expect(res.nonce).toBe("bm9uY2U=");
  });

  it("treats usernames case-insensitively for register, login and lookup", async () => {
    const db = openDb(":memory:");
    await registerUser(db, { ...base, username: "Evdokim" }, SECRET);
    // login with a different case resolves the same account
    const res = await loginUser(db, { username: "evdokim", authKey: base.authKey }, SECRET);
    expect(res.encryptedPrivateKey).toBe("ZW5j");
    // contact lookup by any case finds the user
    expect(getUserId(db, "EVDOKIM")).not.toBeNull();
    expect(getPublicKey(db, "evdokim")!.username).toBe("evdokim");
    // a second registration in another case collides (no duplicate identities)
    await expect(registerUser(db, { ...base, username: "EVDOKIM" }, SECRET))
      .rejects.toThrow("username taken");
  });

  it("rejects a wrong authKey", async () => {
    const db = openDb(":memory:");
    await registerUser(db, base, SECRET);
    await expect(loginUser(db, { username: "alice", authKey: "d3Jvbmc=" }, SECRET))
      .rejects.toThrow("invalid credentials");
  });
});
