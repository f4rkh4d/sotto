// The user's own avatar photo lives only on this device (localStorage, base64).
// It is re-encrypted per recipient on demand, so it is never stored in the clear
// anywhere off-device. We keep the raw bytes so we can wrap the key for each new
// contact who requests it.

const KEY = "sotto.avatar.photo";
interface Stored { bytes: number[]; mime: string; }

export function setOwnPhoto(bytes: Uint8Array, mime: string): void {
  try { localStorage.setItem(KEY, JSON.stringify({ bytes: Array.from(bytes), mime } as Stored)); } catch { /* full */ }
}

export function getOwnPhoto(): { bytes: Uint8Array; mime: string } | null {
  try {
    const raw = localStorage.getItem(KEY); if (!raw) return null;
    const o = JSON.parse(raw) as Stored;
    if (!Array.isArray(o.bytes) || typeof o.mime !== "string") return null;
    return { bytes: new Uint8Array(o.bytes), mime: o.mime };
  } catch { return null; }
}

export function clearOwnPhoto(): void {
  try { localStorage.removeItem(KEY); } catch { /* noop */ }
}
