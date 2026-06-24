import { describe, it, expect } from "vitest";
import { serializeSession, parseSession } from "../src/lib/session.js";
import type { Session } from "../src/api.js";

const sample: Session = {
  jwt: "jwt.token.here",
  username: "mara.k",
  publicKey: "cHVibGljLWtleQ==",
  privateKey: new Uint8Array([1, 2, 3, 250, 128, 0, 99])
};

describe("session serialization", () => {
  it("round-trips a session, preserving private-key bytes", () => {
    const back = parseSession(serializeSession(sample))!;
    expect(back.jwt).toBe(sample.jwt);
    expect(back.username).toBe(sample.username);
    expect(back.publicKey).toBe(sample.publicKey);
    expect(Array.from(back.privateKey)).toEqual(Array.from(sample.privateKey));
  });

  it("returns null on malformed input", () => {
    expect(parseSession("not json")).toBeNull();
    expect(parseSession(JSON.stringify({ jwt: "x" }))).toBeNull();
  });
});
