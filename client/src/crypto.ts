import _sodium from "libsodium-wrappers-sumo";

let sodium: typeof _sodium;
export const ready = (async () => { await _sodium.ready; sodium = _sodium; })();

const b64 = (u: Uint8Array) => sodium.to_base64(u, sodium.base64_variants.ORIGINAL);
const unb64 = (s: string) => sodium.from_base64(s, sodium.base64_variants.ORIGINAL);

export const toB64 = (u: Uint8Array) => b64(u);
export const fromB64 = (s: string) => unb64(s);

/** Deterministic 32-byte hash of a string, returned as hex. */
export function hashHex(input: string): string {
  return sodium.to_hex(sodium.crypto_generichash(32, sodium.from_string(input)));
}

export async function deriveKeys(password: string, username: string) {
  await ready;
  // deterministic 16-byte salt from username so login reproduces the key
  const salt = sodium.crypto_generichash(16, sodium.from_string("sotto:" + username));
  const raw = sodium.crypto_pwhash(
    64, password, salt,
    sodium.crypto_pwhash_OPSLIMIT_INTERACTIVE,
    sodium.crypto_pwhash_MEMLIMIT_INTERACTIVE,
    sodium.crypto_pwhash_ALG_ARGON2ID13
  );
  return { authKey: b64(raw.slice(0, 32)), wrapKey: raw.slice(32, 64) };
}

export async function generateIdentity() {
  await ready;
  const kp = sodium.crypto_box_keypair();
  return { publicKey: b64(kp.publicKey), privateKey: kp.privateKey };
}

export function wrapPrivateKey(privateKey: Uint8Array, wrapKey: Uint8Array) {
  const nonce = sodium.randombytes_buf(sodium.crypto_secretbox_NONCEBYTES);
  const ct = sodium.crypto_secretbox_easy(privateKey, nonce, wrapKey);
  return { encryptedPrivateKey: b64(ct), nonce: b64(nonce) };
}

export function unwrapPrivateKey(encryptedPrivateKey: string, nonce: string, wrapKey: Uint8Array) {
  return sodium.crypto_secretbox_open_easy(unb64(encryptedPrivateKey), unb64(nonce), wrapKey);
}

export function encryptMessage(text: string, recipientPubB64: string, senderPriv: Uint8Array) {
  const nonce = sodium.randombytes_buf(sodium.crypto_box_NONCEBYTES);
  const ct = sodium.crypto_box_easy(sodium.from_string(text), nonce, unb64(recipientPubB64), senderPriv);
  return { ciphertext: b64(ct), nonce: b64(nonce) };
}

export function decryptMessage(ciphertext: string, nonce: string, senderPubB64: string, recipientPriv: Uint8Array) {
  const pt = sodium.crypto_box_open_easy(unb64(ciphertext), unb64(nonce), unb64(senderPubB64), recipientPriv);
  return sodium.to_string(pt);
}

// --- hybrid scheme for binary attachments (images) ---
// Seal the bytes once under a random symmetric key, then wrap that small key to
// each recipient's public key. For groups the heavy blob is encrypted only once.

export function sealBlob(bytes: Uint8Array) {
  const key = sodium.crypto_secretbox_keygen();
  const nonce = sodium.randombytes_buf(sodium.crypto_secretbox_NONCEBYTES);
  const ct = sodium.crypto_secretbox_easy(bytes, nonce, key);
  return { key, ciphertext: b64(ct), nonce: b64(nonce) };
}

export function unsealBlob(ciphertext: string, nonce: string, key: Uint8Array): Uint8Array {
  return sodium.crypto_secretbox_open_easy(unb64(ciphertext), unb64(nonce), key);
}

export function wrapKeyFor(key: Uint8Array, recipientPubB64: string, senderPriv: Uint8Array) {
  const nonce = sodium.randombytes_buf(sodium.crypto_box_NONCEBYTES);
  const kc = sodium.crypto_box_easy(key, nonce, unb64(recipientPubB64), senderPriv);
  return { keyCipher: b64(kc), keyNonce: b64(nonce) };
}

export function unwrapKey(keyCipher: string, keyNonce: string, senderPubB64: string, recipientPriv: Uint8Array): Uint8Array {
  return sodium.crypto_box_open_easy(unb64(keyCipher), unb64(keyNonce), unb64(senderPubB64), recipientPriv);
}
