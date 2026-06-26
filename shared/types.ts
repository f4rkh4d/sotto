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
export interface PublicKeyResult {
  username: string;
  publicKey: string;
  genStyle?: string;   // generative avatar style id
  genAccent?: number;  // generative avatar hue 0-359
}
export interface ProfileBody { genStyle: string; genAccent: number; }

// A chat message carried over the wire. For text, `ciphertext`/`nonce` is a
// crypto_box of the body. For images, it is a secretbox of the image bytes and
// `keyCipher`/`keyNonce` is the boxed symmetric key (hybrid scheme). `groupId`
// routes the message to a group thread; absent means a 1:1 DM.
export interface MessagePayload {
  id?: string;
  to: string;            // recipient handle (each group member gets their own copy)
  from?: string;         // sender handle (filled by server)
  kind?: "text" | "image" | "voice" | "video" | "file";
  ciphertext: string;
  nonce: string;
  keyCipher?: string;    // image/voice: boxed symmetric key
  keyNonce?: string;
  mime?: string;         // image/voice
  duration?: number;     // voice: seconds
  ttl: number;
  groupId?: string;
  groupName?: string;
  replyToId?: string;    // id of the message this one replies to (preview rebuilt locally, never plaintext on wire)
  createdAt?: number;
}

// An end-to-end-encrypted profile photo, sealed once and keyed per recipient
// (hybrid scheme, same as images). Relayed live; never stored on the server.
export interface PhotoPayload {
  to: string; from?: string;
  ciphertext: string; nonce: string; keyCipher: string; keyNonce: string; mime: string;
}

// WS frames (discriminated union on `t`)
export type WsFrame =
  | { t: "auth"; jwt: string }
  | { t: "authed"; userId: number }
  | { t: "presence"; username: string; online: boolean }
  | ({ t: "message" } & MessagePayload)
  | ({ t: "secret" } & MessagePayload)
  | { t: "group-invite"; to: string; from?: string; groupId: string; name: string; members: string[] }
  | { t: "ack"; id: string }
  | { t: "typing"; to: string; from?: string; groupId?: string }
  | { t: "reaction"; to: string; from?: string; msgId: string; emoji: string; remove?: boolean; groupId?: string }
  | ({ t: "profile-photo" } & PhotoPayload)
  | { t: "profile-request"; to: string; from?: string }
  | { t: "pin"; to: string; from?: string; msgId: string; unpin?: boolean; groupId?: string }
  | { t: "request-accept"; to: string; from?: string }
  | { t: "read"; to: string; from?: string; msgId: string; groupId?: string }
  | { t: "edit"; to: string; from?: string; msgId: string; ciphertext: string; nonce: string; groupId?: string }
  | { t: "unsend"; to: string; from?: string; msgId: string; groupId?: string }
  | { t: "call-offer"; to: string; from?: string; sdp: string }
  | { t: "call-answer"; to: string; from?: string; sdp: string }
  | { t: "call-ice"; to: string; from?: string; candidate: string }
  | { t: "call-end"; to: string; from?: string; reason?: string }
  | { t: "error"; message: string };

export interface IceServer { urls: string[]; username?: string; credential?: string; }
export interface TurnResult { iceServers: IceServer[]; }
