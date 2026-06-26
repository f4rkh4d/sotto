import type { ChatMessage, Reaction, Group } from "../store.js";

// Local history persistence. The identity private key already lives in
// localStorage as plaintext bytes (see lib/session.ts), so history is stored in
// IndexedDB at the same trust level - we make no stronger claim. Secret-chat
// messages are never written; expired disappearing messages are dropped on load.

const SNAPSHOT_VERSION = 1;

export interface StoredMessage extends Omit<ChatMessage, "imageUrl" | "bytes"> {
  bytes?: number[];
}
export interface Snapshot {
  v: number;
  messages: Record<string, StoredMessage[]>;
  groups: Group[];
  partnerKeys: [string, string][];
  profiles: [string, { style?: string; accent?: number }][];
  pinned: [string, string[]][];
  reactions: [string, Reaction[]][];
  unread: [string, number][];
  accepted?: string[];
  pendingOut?: string[];
  drafts?: [string, string][];
}
export interface PersistInput {
  messages: Map<string, ChatMessage[]>;
  groups: Map<string, Group>;
  partnerKeys: Map<string, string>;
  profiles: Map<string, { style?: string; accent?: number }>;
  pinned: Map<string, string[]>;
  reactions: Map<string, Reaction[]>;
  unread: Map<string, number>;
  accepted: Set<string>;
  pendingOut: Set<string>;
  drafts: Map<string, string>;
}
export type DecodedSnapshot = PersistInput;

export function encodeSnapshot(c: PersistInput): Snapshot {
  const messages: Record<string, StoredMessage[]> = {};
  for (const [cid, list] of c.messages) {
    const kept: StoredMessage[] = [];
    for (const m of list) {
      if (m.secret) continue;                       // never persist secret chats
      const { imageUrl, bytes, ...rest } = m;
      kept.push({ ...rest, bytes: bytes ? Array.from(bytes) : undefined });
    }
    if (kept.length) messages[cid] = kept;
  }
  return {
    v: SNAPSHOT_VERSION,
    messages,
    groups: [...c.groups.values()],
    partnerKeys: [...c.partnerKeys.entries()],
    profiles: [...c.profiles.entries()],
    pinned: [...c.pinned.entries()],
    reactions: [...c.reactions.entries()],
    unread: [...c.unread.entries()],
    accepted: [...c.accepted],
    pendingOut: [...c.pendingOut],
    drafts: [...c.drafts.entries()].filter(([, v]) => v.trim().length > 0)
  };
}

export function decodeSnapshot(s: Snapshot, now: number): DecodedSnapshot {
  const messages = new Map<string, ChatMessage[]>();
  for (const cid of Object.keys(s.messages ?? {})) {
    const list: ChatMessage[] = [];
    for (const sm of s.messages[cid]) {
      if (sm.expiresAt != null && sm.expiresAt <= now) continue;   // expired
      const { bytes, ...rest } = sm;
      list.push({ ...rest, imageUrl: undefined, bytes: bytes ? new Uint8Array(bytes) : undefined });
    }
    if (list.length) messages.set(cid, list);
  }
  const groups = new Map<string, Group>();
  for (const g of s.groups ?? []) groups.set(g.id, g);
  return {
    messages, groups,
    partnerKeys: new Map(s.partnerKeys ?? []),
    profiles: new Map(s.profiles ?? []),
    pinned: new Map(s.pinned ?? []),
    reactions: new Map(s.reactions ?? []),
    unread: new Map(s.unread ?? []),
    accepted: new Set(s.accepted ?? []),
    pendingOut: new Set(s.pendingOut ?? []),
    drafts: new Map(s.drafts ?? [])
  };
}

// ---- IndexedDB wrapper (Task 2) ----

const DB_NAME = "sotto";
const STORE = "snapshots";

function openDb(): Promise<IDBDatabase | null> {
  return new Promise(resolve => {
    try {
      if (typeof indexedDB === "undefined") { resolve(null); return; }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

export async function loadSnapshot(username: string): Promise<Snapshot | null> {
  const db = await openDb(); if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE, "readonly");
      const r = tx.objectStore(STORE).get(username);
      r.onsuccess = () => resolve((r.result as Snapshot) ?? null);
      r.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

export async function saveSnapshot(username: string, snap: Snapshot): Promise<void> {
  const db = await openDb(); if (!db) return;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(snap, username);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch { resolve(); }
  });
}

export async function clearSnapshot(username: string): Promise<void> {
  const db = await openDb(); if (!db) return;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(username);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch { resolve(); }
  });
}

export function rehydrateMedia(d: DecodedSnapshot, toObjectUrl: (b: Uint8Array, mime: string) => string): void {
  for (const list of d.messages.values()) {
    for (const m of list) {
      if ((m.kind === "image" || m.kind === "voice" || m.kind === "video" || m.kind === "file") && m.bytes && m.mime) {
        m.imageUrl = toObjectUrl(m.bytes, m.mime);
      }
    }
  }
}

export function createDebouncedSaver(username: string, ms: number): (input: PersistInput) => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: PersistInput | null = null;
  return (input: PersistInput) => {
    pending = input;
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      const snap = encodeSnapshot(pending!); pending = null;
      void saveSnapshot(username, snap);
    }, ms);
  };
}
