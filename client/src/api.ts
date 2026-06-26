import { ready, deriveKeys, generateIdentity, wrapPrivateKey, unwrapPrivateKey } from "./crypto.js";
import type { LoginResult, PublicKeyResult, WsFrame } from "../../shared/types.js";

export interface Session {
  jwt: string; username: string; publicKey: string; privateKey: Uint8Array;
  genStyle?: string; genAccent?: number;
}

// Usernames are case-insensitive. Normalize here so key derivation (which uses
// the username as salt) and server storage both use the canonical lowercase form.
export function normHandle(username: string): string {
  return username.trim().toLowerCase();
}

export async function register(username: string, password: string): Promise<Session> {
  await ready;
  const handle = normHandle(username);
  const { authKey, wrapKey } = await deriveKeys(password, handle);
  const id = await generateIdentity();
  const wrapped = wrapPrivateKey(id.privateKey, wrapKey);
  const res = await fetch("/api/register", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: handle, authKey, publicKey: id.publicKey, ...wrapped })
  });
  if (!res.ok) throw new Error((await res.json()).error ?? "register failed");
  const { jwt } = await res.json();
  return { jwt, username: handle, publicKey: id.publicKey, privateKey: id.privateKey };
}

export async function login(username: string, password: string): Promise<Session> {
  await ready;
  const handle = normHandle(username);
  // Primary: keys derived from the normalized handle (all accounts since the
  // case-insensitive change). Fallback: accounts registered before that change
  // derived their keys from the username exactly as typed - retry with the raw
  // form so legacy mixed-case accounts still log in.
  try {
    return await attemptLogin(handle, password, handle);
  } catch (e) {
    const raw = username.trim();
    if (raw !== handle) return await attemptLogin(handle, password, raw);
    throw e;
  }
}

async function attemptLogin(handle: string, password: string, salt: string): Promise<Session> {
  const { authKey, wrapKey } = await deriveKeys(password, salt);
  const res = await fetch("/api/login", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: handle, authKey })
  });
  if (!res.ok) throw new Error("invalid credentials");
  const data = await res.json() as LoginResult;
  const privateKey = unwrapPrivateKey(data.encryptedPrivateKey, data.nonce, wrapKey);
  const keyRes = await fetchPublicKey(handle);
  return { jwt: data.jwt, username: handle, publicKey: keyRes.publicKey, privateKey, genStyle: keyRes.genStyle, genAccent: keyRes.genAccent };
}

export async function fetchPublicKey(username: string): Promise<PublicKeyResult> {
  const res = await fetch(`/api/users/${encodeURIComponent(username)}/key`);
  if (!res.ok) throw new Error("user not found");
  return res.json();
}

export async function saveProfile(jwt: string, genStyle: string, genAccent: number): Promise<void> {
  await fetch("/api/profile", {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${jwt}` },
    body: JSON.stringify({ genStyle, genAccent })
  });
}

export function backoffDelay(attempt: number): number {
  return Math.min(1000 * 2 ** attempt, 30000);
}

export class WsClient {
  private ws?: WebSocket;
  private attempt = 0;
  private queue: WsFrame[] = [];
  private handlers: ((f: WsFrame) => void)[] = [];
  constructor(private jwt: string) {}

  connect() {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    this.ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws.onopen = () => {
      this.attempt = 0;
      this.raw({ t: "auth", jwt: this.jwt });
      for (const f of this.queue.splice(0)) this.raw(f);
    };
    this.ws.onmessage = (e) => {
      const f = JSON.parse(e.data) as WsFrame;
      this.handlers.forEach(h => h(f));
    };
    this.ws.onclose = () => {
      const d = backoffDelay(this.attempt++);
      setTimeout(() => this.connect(), d);
    };
  }
  onFrame(cb: (f: WsFrame) => void) { this.handlers.push(cb); }
  private raw(f: WsFrame) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(f));
    else if (f.t === "message") this.queue.push(f); // only normal messages queue
  }
  send(p: Omit<Extract<WsFrame, { t: "message" }>, "t">) {
    this.raw({ t: "message", ...p });
  }
  sendSecret(p: Omit<Extract<WsFrame, { t: "secret" }>, "t">) {
    this.raw({ t: "secret", ...p });
  }
  sendInvite(to: string, groupId: string, name: string, members: string[]) {
    this.raw({ t: "group-invite", to, groupId, name, members });
  }
  sendTyping(to: string, groupId?: string) { this.raw({ t: "typing", to, groupId }); }
  sendReaction(to: string, msgId: string, emoji: string, remove: boolean, groupId?: string) {
    this.raw({ t: "reaction", to, msgId, emoji, remove, groupId });
  }
  sendProfilePhoto(p: Omit<Extract<WsFrame, { t: "profile-photo" }>, "t">) { this.raw({ t: "profile-photo", ...p }); }
  sendProfileRequest(to: string) { this.raw({ t: "profile-request", to }); }
  sendPin(to: string, msgId: string, unpin: boolean, groupId?: string) { this.raw({ t: "pin", to, msgId, unpin, groupId }); }
  sendRequestAccept(to: string) { this.raw({ t: "request-accept", to }); }
  sendRead(to: string, msgId: string, groupId?: string) { this.raw({ t: "read", to, msgId, groupId }); }
  sendEdit(to: string, msgId: string, ciphertext: string, nonce: string, groupId?: string) { this.raw({ t: "edit", to, msgId, ciphertext, nonce, groupId }); }
  sendUnsend(to: string, msgId: string, groupId?: string) { this.raw({ t: "unsend", to, msgId, groupId }); }
  sendCallSignal(s: Extract<WsFrame, { t: "call-offer" | "call-answer" | "call-ice" | "call-end" }>) { this.raw(s); }
}
