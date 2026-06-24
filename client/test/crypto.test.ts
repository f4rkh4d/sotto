import { describe, it, expect } from "vitest";
import {
  deriveKeys, generateIdentity, wrapPrivateKey, unwrapPrivateKey,
  encryptMessage, decryptMessage, sealBlob, unsealBlob, wrapKeyFor, unwrapKey, ready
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

  it("seals a blob once and unwraps the key per recipient (image scheme)", async () => {
    await ready;
    const sender = await generateIdentity();
    const bob = await generateIdentity();
    const carol = await generateIdentity();
    const bytes = new Uint8Array([9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 255, 128]);
    const sealed = sealBlob(bytes);
    // same blob, different wrapped keys for each member
    const toBob = wrapKeyFor(sealed.key, bob.publicKey, sender.privateKey);
    const toCarol = wrapKeyFor(sealed.key, carol.publicKey, sender.privateKey);

    const bobKey = unwrapKey(toBob.keyCipher, toBob.keyNonce, sender.publicKey, bob.privateKey);
    const carolKey = unwrapKey(toCarol.keyCipher, toCarol.keyNonce, sender.publicKey, carol.privateKey);
    expect(Array.from(unsealBlob(sealed.ciphertext, sealed.nonce, bobKey))).toEqual(Array.from(bytes));
    expect(Array.from(unsealBlob(sealed.ciphertext, sealed.nonce, carolKey))).toEqual(Array.from(bytes));
  });
});
