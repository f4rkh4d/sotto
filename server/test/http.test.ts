import { describe, it, expect } from "vitest";
import { openDb } from "../src/db.js";
import { buildApp } from "../src/index.js";

const body = { username: "carol", authKey: "YQ==", publicKey: "cA==", encryptedPrivateKey: "ZQ==", nonce: "bg==" };

describe("http", () => {
  it("registers then serves the public key", async () => {
    const app = buildApp(openDb(":memory:"), "s");
    const reg = await app.inject({ method: "POST", url: "/api/register", payload: body });
    expect(reg.statusCode).toBe(200);
    expect(JSON.parse(reg.body).jwt).toBeTruthy();
    const key = await app.inject({ method: "GET", url: "/api/users/carol/key" });
    expect(JSON.parse(key.body).publicKey).toBe("cA==");
  });

  it("rejects duplicate usernames", async () => {
    const app = buildApp(openDb(":memory:"), "s");
    await app.inject({ method: "POST", url: "/api/register", payload: body });
    const dup = await app.inject({ method: "POST", url: "/api/register", payload: body });
    expect(dup.statusCode).toBe(409);
  });
});
