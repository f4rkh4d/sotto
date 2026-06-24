import { describe, it, expect } from "vitest";
import {
  deriveKeys, generateIdentity, wrapPrivateKey, unwrapPrivateKey,
  encryptMessage, decryptMessage
} from "../src/crypto.js";

describe("crypto", () => {
  it("round-trips a wrapped private key", async () => {
    const { wrapKey } = await deriveKeys("hunter2", "alice");
    const id = await generateIdentity();
    const blob = wrapPrivateKey(id.privateKey, wrapKey);
    const back = unwrapPrivateKey(blob.encryptedPrivateKey, blob.nonce, wrapKey);
    expect(Array.from(back)).toEqual(Array.from(id.privateKey));
  });

  it("encrypts alice->bob and bob decrypts", async () => {
    const a = await generateIdentity();
    const b = await generateIdentity();
    const enc = encryptMessage("hello bob", b.publicKey, a.privateKey);
    const dec = decryptMessage(enc.ciphertext, enc.nonce, a.publicKey, b.privateKey);
    expect(dec).toBe("hello bob");
  });

  it("derives a stable authKey for same inputs", async () => {
    const k1 = await deriveKeys("pw", "user");
    const k2 = await deriveKeys("pw", "user");
    expect(k1.authKey).toBe(k2.authKey);
  });
});
