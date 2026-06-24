// REST DTOs
export interface RegisterBody {
  username: string;
  authKey: string;             // base64, password-derived
  publicKey: string;           // base64 X25519 pub
  encryptedPrivateKey: string; // base64 secretbox blob
  nonce: string;               // base64 nonce for the blob
}
export interface LoginBody { username: string; authKey: string; }
export interface LoginResult {
  jwt: string;
  encryptedPrivateKey: string;
  nonce: string;
}
export interface PublicKeyResult { username: string; publicKey: string; }

// WS frames (discriminated union on `t`)
export type WsFrame =
  | { t: "auth"; jwt: string }
  | { t: "authed"; userId: number }
  | { t: "presence"; username: string; online: boolean }
  | { t: "message"; id?: string; to: string; from?: string; ciphertext: string; nonce: string; ttl: number; createdAt?: number }
  | { t: "secret"; to: string; from?: string; ciphertext: string; nonce: string; ttl: number }
  | { t: "ack"; id: string }
  | { t: "typing"; to: string; from?: string }
  | { t: "error"; message: string };
