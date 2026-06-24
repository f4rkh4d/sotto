import { describe, it, expect, afterEach } from "vitest";
import { createServer } from "node:http";
import { WebSocket } from "ws";
import { openDb } from "../src/db.js";
import { registerUser, issueJwt } from "../src/auth.js";
import { attachWs } from "../src/ws.js";

let server: any;
afterEach(() => server?.close());

function connect(port: number) { return new WebSocket(`ws://localhost:${port}/ws`); }
function next(ws: WebSocket): Promise<any> {
  return new Promise(res => ws.once("message", d => res(JSON.parse(d.toString()))));
}

describe("ws hub", () => {
  it("delivers an e2e message between two online users", async () => {
    const db = openDb(":memory:");
    const a = await registerUser(db, { username: "a", authKey: "1", publicKey: "p", encryptedPrivateKey: "e", nonce: "n" }, "s");
    const b = await registerUser(db, { username: "b", authKey: "2", publicKey: "p", encryptedPrivateKey: "e", nonce: "n" }, "s");
    server = createServer(); attachWs(server, db, "s");
    await new Promise<void>(r => server.listen(0, r));
    const port = server.address().port;

    const wa = connect(port); await new Promise(r => wa.once("open", r));
    wa.send(JSON.stringify({ t: "auth", jwt: issueJwt(a.userId, "s") })); await next(wa);
    const wb = connect(port); await new Promise(r => wb.once("open", r));
    wb.send(JSON.stringify({ t: "auth", jwt: issueJwt(b.userId, "s") })); await next(wb);

    wa.send(JSON.stringify({ t: "message", to: "b", ciphertext: "CT", nonce: "NN", ttl: 0 }));
    const got = await next(wb);
    expect(got.t).toBe("message");
    expect(got.ciphertext).toBe("CT");
    expect(got.from).toBe("a");
    wa.close(); wb.close();
  });
});
