import type { Session } from "../api.js";

// Persist the session so a refresh keeps the user logged in. The identity
// private key lives in localStorage as raw bytes. This trades some XSS exposure
// for usability; it never leaves the device and the server still never sees it.

const KEY = "sotto.session";

interface Serialized {
  jwt: string; username: string; publicKey: string; privateKey: number[];
  genStyle?: string; genAccent?: number;
}

export function serializeSession(s: Session): string {
  const out: Serialized = {
    jwt: s.jwt, username: s.username, publicKey: s.publicKey,
    privateKey: Array.from(s.privateKey), genStyle: s.genStyle, genAccent: s.genAccent
  };
  return JSON.stringify(out);
}

export function parseSession(json: string): Session | null {
  try {
    const o = JSON.parse(json) as Serialized;
    if (!o || typeof o.jwt !== "string" || typeof o.username !== "string"
        || typeof o.publicKey !== "string" || !Array.isArray(o.privateKey)) return null;
    return {
      jwt: o.jwt, username: o.username, publicKey: o.publicKey, privateKey: new Uint8Array(o.privateKey),
      genStyle: o.genStyle, genAccent: o.genAccent
    };
  } catch { return null; }
}

export function saveSession(s: Session): void {
  try { localStorage.setItem(KEY, serializeSession(s)); } catch { /* storage unavailable */ }
}

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? parseSession(raw) : null;
  } catch { return null; }
}

export function clearSession(): void {
  try { localStorage.removeItem(KEY); } catch { /* storage unavailable */ }
}
