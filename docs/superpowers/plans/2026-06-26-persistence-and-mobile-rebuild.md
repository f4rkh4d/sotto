# Sotto Persistence + Mobile-First Rebuild Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Persist chat history (so a reload no longer wipes it) and rebuild the mobile experience as mobile-first, keeping the hand-built Sotto look.

**Architecture:** Add an IndexedDB-backed snapshot persistence layer with a pure
encode/decode core (unit-tested) and a thin guarded IDB wrapper. Hydrate the
in-memory `collections` ref on boot; debounce-save on every mutation. Then
rewrite the mobile CSS layer and add touch interaction hooks (long-press action
sheet, visualViewport keyboard handling).

**Tech Stack:** React 18 + TypeScript + Vite, libsodium-wrappers-sumo, IndexedDB,
vitest (node environment).

## Global Constraints

- Output rule: no em/en dashes anywhere; only regular "-". No emojis in UI copy beyond existing reaction sets.
- No Claude / AI attribution in commits or any artifact.
- Vitest runs in `environment: "node"` - persistence unit tests must not require DOM or a real IndexedDB.
- Secret-chat messages (`secret === true`) must NEVER be persisted.
- Identity private key already lives in localStorage plaintext; do not claim stronger "encrypted at rest" than that. History is stored at the same trust level.
- Disappearing messages: on hydrate, drop messages whose `expiresAt <= Date.now()`; keep live ones with original `expiresAt`.
- Follow existing code style: 2-space indent, `.js` import extensions in TS source, focused files.
- Persist full history including media, no size cap (product decision).

---

## Part A - Persistence

### Task 1: Snapshot encode/decode core

**Files:**
- Create: `client/src/lib/persist.ts`
- Test: `client/test/persist.test.ts`

**Interfaces:**
- Consumes: `ChatMessage`, `Reaction`, `Group` from `../store.js`.
- Produces:
  - `type Snapshot` - plain JSON-safe object: `{ v: number; messages: Record<string, StoredMessage[]>; groups: Group[]; partnerKeys: [string,string][]; profiles: [string, {style?:string;accent?:number}][]; pinned: [string,string][]; reactions: [string, Reaction[]][]; unread: [string,number][] }`
  - `interface StoredMessage` - `ChatMessage` minus `imageUrl`, plus optional `bytes?: number[]` (media bytes as a plain number array so the snapshot is structured-clone and JSON safe).
  - `encodeSnapshot(c: PersistInput): Snapshot` where `PersistInput = { messages: Map<string, ChatMessage[]>; groups: Map<string, Group>; partnerKeys: Map<string,string>; profiles: Map<string,{style?:string;accent?:number}>; pinned: Map<string,string[]>; reactions: Map<string, Reaction[]>; unread: Map<string,number> }`. Drops `secret` messages and the live `imageUrl`/`mine` recompute fields are kept as-is except `imageUrl` which is dropped.
  - `decodeSnapshot(s: Snapshot, now: number): DecodedSnapshot` returning the same Map shapes as `PersistInput`, with expired messages (`expiresAt != null && expiresAt <= now`) dropped and `imageUrl` left undefined (rehydrated later by caller from `bytes`).

- [ ] **Step 1: Write the failing test**

```ts
// client/test/persist.test.ts
import { describe, it, expect } from "vitest";
import { encodeSnapshot, decodeSnapshot } from "../src/lib/persist.js";
import type { ChatMessage, Group, Reaction } from "../src/store.js";

function msg(p: Partial<ChatMessage>): ChatMessage {
  return { id: "1", from: "a", to: "b", text: "hi", kind: "text", mine: true,
    secret: false, expiresAt: null, createdAt: 1000, ...p };
}

describe("snapshot encode/decode", () => {
  it("round-trips plain text messages", () => {
    const input = {
      messages: new Map([["bob", [msg({ id: "m1", text: "hello" })]]]),
      groups: new Map<string, Group>(),
      partnerKeys: new Map([["bob", "KEY"]]),
      profiles: new Map([["bob", { style: "mosaic", accent: 2 }]]),
      pinned: new Map([["bob", ["m1"]]]),
      reactions: new Map<string, Reaction[]>([["m1", [{ emoji: "🔥", from: "bob" }]]]),
      unread: new Map([["bob", 3]])
    };
    const snap = encodeSnapshot(input);
    const out = decodeSnapshot(snap, 2000);
    expect(out.messages.get("bob")![0].text).toBe("hello");
    expect(out.partnerKeys.get("bob")).toBe("KEY");
    expect(out.pinned.get("bob")).toEqual(["m1"]);
    expect(out.reactions.get("m1")![0].emoji).toBe("🔥");
    expect(out.unread.get("bob")).toBe(3);
  });

  it("never persists secret messages", () => {
    const input = baseInput([msg({ id: "s1", secret: true }), msg({ id: "n1", secret: false })]);
    const snap = encodeSnapshot(input);
    expect(snap.messages["bob"].map(m => m.id)).toEqual(["n1"]);
  });

  it("drops expired disappearing messages on decode", () => {
    const input = baseInput([msg({ id: "live", expiresAt: 5000 }), msg({ id: "dead", expiresAt: 1500 })]);
    const out = decodeSnapshot(encodeSnapshot(input), 2000);
    expect(out.messages.get("bob")!.map(m => m.id)).toEqual(["live"]);
  });

  it("preserves media bytes and drops the stale object URL", () => {
    const input = baseInput([msg({ id: "img", kind: "image", imageUrl: "blob:stale", mime: "image/png", bytes: new Uint8Array([1,2,3]) as any })]);
    const snap = encodeSnapshot(input);
    expect(snap.messages["bob"][0].bytes).toEqual([1,2,3]);
    expect((snap.messages["bob"][0] as any).imageUrl).toBeUndefined();
    const out = decodeSnapshot(snap, 0);
    expect(out.messages.get("bob")![0].imageUrl).toBeUndefined();
    expect(out.messages.get("bob")![0].bytes).toEqual(new Uint8Array([1,2,3]));
  });
});

function baseInput(messages: ChatMessage[]) {
  return {
    messages: new Map([["bob", messages]]),
    groups: new Map<string, Group>(), partnerKeys: new Map<string,string>(),
    profiles: new Map(), pinned: new Map<string,string[]>(),
    reactions: new Map<string, Reaction[]>(), unread: new Map<string,number>()
  };
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ~/Projects/sotto/client && npx vitest run test/persist.test.ts`
Expected: FAIL - `encodeSnapshot` is not exported / module not found.

- [ ] **Step 3: Add `bytes` to the message type**

In `client/src/store.ts`, add to `interface ChatMessage` (after `imageUrl?`):

```ts
  bytes?: Uint8Array;   // raw decrypted media, kept for persistence (image/voice)
```

- [ ] **Step 4: Implement the encode/decode core**

```ts
// client/src/lib/persist.ts
import type { ChatMessage, Reaction, Group } from "../store.js";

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
}
export interface PersistInput {
  messages: Map<string, ChatMessage[]>;
  groups: Map<string, Group>;
  partnerKeys: Map<string, string>;
  profiles: Map<string, { style?: string; accent?: number }>;
  pinned: Map<string, string[]>;
  reactions: Map<string, Reaction[]>;
  unread: Map<string, number>;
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
    unread: [...c.unread.entries()]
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
    unread: new Map(s.unread ?? [])
  };
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd ~/Projects/sotto/client && npx vitest run test/persist.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
cd ~/Projects/sotto && git add client/src/lib/persist.ts client/test/persist.test.ts client/src/store.ts && git commit -m "Add snapshot encode/decode core for chat persistence"
```

---

### Task 2: IndexedDB wrapper + hydrate helper

**Files:**
- Modify: `client/src/lib/persist.ts`

**Interfaces:**
- Consumes: `Snapshot`, `encodeSnapshot`, `decodeSnapshot`, `PersistInput`, `DecodedSnapshot` from Task 1.
- Produces:
  - `async function loadSnapshot(username: string): Promise<Snapshot | null>` - reads the per-user record; resolves `null` if absent or IDB unavailable.
  - `async function saveSnapshot(username: string, snap: Snapshot): Promise<void>` - writes; swallows errors.
  - `async function clearSnapshot(username: string): Promise<void>`.
  - `function rehydrateMedia(d: DecodedSnapshot, toObjectUrl: (bytes: Uint8Array, mime: string) => string): void` - mutates messages in place, setting `imageUrl` from `bytes` for `image`/`voice` messages that have bytes and a mime.
  - `createDebouncedSaver(username: string, ms: number): (input: PersistInput) => void` - returns a function that schedules a single coalesced `saveSnapshot(encodeSnapshot(input))`.

- [ ] **Step 1: Implement the IDB wrapper (append to `persist.ts`)**

```ts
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
      if ((m.kind === "image" || m.kind === "voice") && m.bytes && m.mime) {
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
```

- [ ] **Step 2: Type-check**

Run: `cd ~/Projects/sotto/client && npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Run the existing persist tests (regression)**

Run: `cd ~/Projects/sotto/client && npx vitest run test/persist.test.ts`
Expected: PASS (unchanged - the pure core still works).

- [ ] **Step 4: Commit**

```bash
cd ~/Projects/sotto && git add client/src/lib/persist.ts && git commit -m "Add IndexedDB snapshot wrapper, media rehydrate, debounced saver"
```

---

### Task 3: Keep media bytes on send and receive

**Files:**
- Modify: `client/src/ui/ChatView.tsx` (the three media senders: `sendImage`, `finishRec`; and image already has bytes)
- Modify: `client/src/ui/ChatList.tsx` (receive handler around line 156-174)

**Interfaces:**
- Consumes: `ChatMessage.bytes` field from Task 1.
- Produces: persisted snapshots will now contain media bytes; no exported symbols.

- [ ] **Step 1: ChatView - stash bytes on image send**

In `client/src/ui/ChatView.tsx`, in `sendImage`, change the `pushLocal({ id, text: "", kind: "image", imageUrl: bytesToObjectUrl(img.bytes, img.mime), ... })` call to also pass `bytes: img.bytes`:

```ts
    pushLocal({ id, text: "", kind: "image", imageUrl: bytesToObjectUrl(img.bytes, img.mime), bytes: img.bytes, mime: img.mime, secret, expiresAt: effTtl > 0 ? now + effTtl * 1000 : null, createdAt: now, status: secret ? undefined : "sent" });
```

- [ ] **Step 2: ChatView - stash bytes on voice send**

In `finishRec`, change the voice `pushLocal` to include `bytes: v.bytes`:

```ts
    pushLocal({ id, text: "", kind: "voice", imageUrl: bytesToObjectUrl(v.bytes, v.mime), bytes: v.bytes, mime: v.mime, duration: Math.round(v.duration), secret, expiresAt: effTtl > 0 ? now + effTtl * 1000 : null, createdAt: now, status: secret ? undefined : "sent" });
```

- [ ] **Step 3: ChatList - stash bytes on receive**

In `client/src/ui/ChatList.tsx`, the media decrypt branch sets `imageUrl = bytesToObjectUrl(bytes, mime)`. Capture the bytes into the pushed message. Change:

```ts
        let kind: "text" | "image" | "voice" = "text"; let text = ""; let imageUrl: string | undefined; let mime: string | undefined;
        let mediaBytes: Uint8Array | undefined;
        try {
          if ((f.kind === "image" || f.kind === "voice") && f.keyCipher && f.keyNonce && f.mime) {
            const key = unwrapKey(f.keyCipher, f.keyNonce, senderKey, session.privateKey);
            const bytes = unsealBlob(f.ciphertext, f.nonce, key);
            kind = f.kind; mime = f.mime; imageUrl = bytesToObjectUrl(bytes, mime); mediaBytes = bytes;
          } else {
            text = decryptMessage(f.ciphertext, f.nonce, senderKey, session.privateKey);
          }
        } catch { text = "Cannot decrypt this message."; }
```

and add `bytes: mediaBytes` to the `list.push({ ... })` object (after `mime,`):

```ts
        list.push({
          id: (f as any).id ?? crypto.randomUUID(), from, to: cid, text, kind, imageUrl, mime, bytes: mediaBytes,
          duration: (f as any).duration, replyToId: (f as any).replyToId,
          mine: false, secret: f.t === "secret",
          expiresAt: f.ttl > 0 ? Date.now() + f.ttl * 1000 : null, createdAt: Date.now()
        });
```

- [ ] **Step 4: Type-check**

Run: `cd ~/Projects/sotto/client && npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
cd ~/Projects/sotto && git add client/src/ui/ChatView.tsx client/src/ui/ChatList.tsx && git commit -m "Retain decrypted media bytes on messages for persistence"
```

---

### Task 4: Hydrate on boot + save on change

**Files:**
- Modify: `client/src/App.tsx`
- Modify: `client/src/ui/ChatList.tsx` (call the saver inside `bump`)

**Interfaces:**
- Consumes: `loadSnapshot`, `decodeSnapshot`, `rehydrateMedia`, `createDebouncedSaver`, `clearSnapshot` from Tasks 1-2; `bytesToObjectUrl` from `../lib/image.js`.
- Produces: a `persistInput()` accessor on the store so `ChatList.bump` can trigger a save. Add to `StoreState` in `store.ts`: `requestPersist?: () => void;`.

- [ ] **Step 1: store.ts - add the persist hook to StoreState**

In `client/src/store.ts`, add to `interface StoreState` (after `typing`):

```ts
  requestPersist: () => void;   // schedule a debounced save of current collections
}
```

- [ ] **Step 2: App.tsx - hydrate and wire the saver**

Rewrite `client/src/App.tsx` to hydrate before showing the chat UI and provide `requestPersist`:

```tsx
import { useEffect, useMemo, useRef, useState } from "react";
import { StoreContext, type StoreState, type ChatMessage } from "./store.js";
import { type Session, saveProfile } from "./api.js";
import { ready } from "./crypto.js";
import { loadSession, saveSession, clearSession } from "./lib/session.js";
import { loadSnapshot, decodeSnapshot, rehydrateMedia, createDebouncedSaver, clearSnapshot } from "./lib/persist.js";
import { bytesToObjectUrl } from "./lib/image.js";
import type { Group } from "./store.js";
import { Login } from "./ui/Login.js";
import { Register } from "./ui/Register.js";
import { ChatList } from "./ui/ChatList.js";

function freshCollections() {
  return {
    partnerKeys: new Map<string, string>(),
    profiles: new Map<string, { style?: string; accent?: number }>(),
    avatarPhotos: new Map<string, string>(),
    groups: new Map<string, Group>(),
    messages: new Map<string, ChatMessage[]>(),
    reactions: new Map<string, import("./store.js").Reaction[]>(),
    pinned: new Map<string, string[]>(),
    unread: new Map<string, number>(),
    online: new Set<string>(),
    typing: new Map<string, Set<string>>()
  };
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [booting, setBooting] = useState(true);
  const [authView, setAuthView] = useState<"login" | "register">("register");

  const collections = useRef(freshCollections());
  const saver = useRef<((input: any) => void) | null>(null);

  function persistInput() {
    const c = collections.current;
    return {
      messages: c.messages, groups: c.groups, partnerKeys: c.partnerKeys,
      profiles: c.profiles, pinned: c.pinned, reactions: c.reactions, unread: c.unread
    };
  }
  function requestPersist() {
    if (session && saver.current) saver.current(persistInput());
  }

  useEffect(() => {
    ready.then(async () => {
      const s = loadSession();
      if (s) {
        saver.current = createDebouncedSaver(s.username, 400);
        const snap = await loadSnapshot(s.username);
        if (snap) {
          const decoded = decodeSnapshot(snap, Date.now());
          rehydrateMedia(decoded, bytesToObjectUrl);
          const c = collections.current;
          c.messages = decoded.messages; c.groups = decoded.groups;
          c.partnerKeys = decoded.partnerKeys; c.profiles = decoded.profiles;
          c.pinned = decoded.pinned; c.reactions = decoded.reactions; c.unread = decoded.unread;
        }
      }
      setSession(s); setBooting(false);
    });
  }, []);

  function setAndPersist(s: Session | null) {
    if (s) {
      saveSession(s);
      if (!saver.current) saver.current = createDebouncedSaver(s.username, 400);
    } else {
      clearSession();
      const prev = session?.username;
      collections.current = freshCollections();
      saver.current = null;
      if (prev) void clearSnapshot(prev);
    }
    setSession(s);
  }

  function updateProfile(style: string, accent: number) {
    if (!session) return;
    setAndPersist({ ...session, genStyle: style, genAccent: accent });
    saveProfile(session.jwt, style, accent).catch(() => { /* best effort */ });
  }

  const state: StoreState = useMemo(() => ({
    session, logout: () => setAndPersist(null), updateProfile, requestPersist, ...collections.current
  }), [session]);

  if (booting) return <div className="boot"><div className="mark">sotto</div></div>;

  return (
    <StoreContext.Provider value={state}>
      {!session
        ? (authView === "register"
            ? <Register onAuthed={setAndPersist} onSwitch={() => setAuthView("login")} />
            : <Login onAuthed={setAndPersist} onSwitch={() => setAuthView("register")} />)
        : <ChatList />}
    </StoreContext.Provider>
  );
}
```

- [ ] **Step 3: ChatList.tsx - trigger persist from bump**

In `client/src/ui/ChatList.tsx`, change `bump` to also schedule a save:

```ts
  function bump() { store.requestPersist(); force(n => n + 1); }
```

- [ ] **Step 4: Type-check**

Run: `cd ~/Projects/sotto/client && npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 5: Run full client test suite (regression)**

Run: `cd ~/Projects/sotto/client && npx vitest run`
Expected: all pass.

- [ ] **Step 6: Manual verification (persistence)**

Run the app (`cd ~/Projects/sotto && npm --workspace server run dev` in one shell, `npm --workspace client run dev` in another, or the project's documented start). Log in as two users in two browsers, exchange text + a photo + a voice note, then reload each tab.
Expected: history (text, photo, voice) is still present after reload; a secret-chat message sent before reload is gone; a 10s disappearing message sent >10s before reload is gone.

- [ ] **Step 7: Commit**

```bash
cd ~/Projects/sotto && git add client/src/App.tsx client/src/ui/ChatList.tsx client/src/store.ts && git commit -m "Persist chat history to IndexedDB and hydrate on boot"
```

---

## Part B - Mobile-first rebuild

### Task 5: Viewport (keyboard) hook

**Files:**
- Create: `client/src/lib/viewport.ts`
- Test: `client/test/viewport.test.ts`

**Interfaces:**
- Produces:
  - `function keyboardInset(vv: { height: number; offsetTop: number } | null, innerHeight: number): number` - pure: returns pixels the composer must lift by (`max(0, innerHeight - height - offsetTop)`), `0` when `vv` is null.
  - `function useViewportInset(): number` - React hook subscribing to `window.visualViewport` `resize`/`scroll`, returning the current inset; `0` when unavailable.

- [ ] **Step 1: Write the failing test**

```ts
// client/test/viewport.test.ts
import { describe, it, expect } from "vitest";
import { keyboardInset } from "../src/lib/viewport.js";

describe("keyboardInset", () => {
  it("is zero with no visualViewport", () => {
    expect(keyboardInset(null, 800)).toBe(0);
  });
  it("equals the hidden area when keyboard is open", () => {
    expect(keyboardInset({ height: 500, offsetTop: 0 }, 800)).toBe(300);
  });
  it("never goes negative", () => {
    expect(keyboardInset({ height: 900, offsetTop: 0 }, 800)).toBe(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ~/Projects/sotto/client && npx vitest run test/viewport.test.ts`
Expected: FAIL - module not found.

- [ ] **Step 3: Implement**

```ts
// client/src/lib/viewport.ts
import { useEffect, useState } from "react";

export function keyboardInset(
  vv: { height: number; offsetTop: number } | null,
  innerHeight: number
): number {
  if (!vv) return 0;
  return Math.max(0, innerHeight - vv.height - vv.offsetTop);
}

export function useViewportInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setInset(keyboardInset(vv, window.innerHeight));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => { vv.removeEventListener("resize", update); vv.removeEventListener("scroll", update); };
  }, []);
  return inset;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd ~/Projects/sotto/client && npx vitest run test/viewport.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
cd ~/Projects/sotto && git add client/src/lib/viewport.ts client/test/viewport.test.ts && git commit -m "Add visualViewport keyboard-inset hook"
```

---

### Task 6: Long-press hook

**Files:**
- Create: `client/src/lib/longpress.ts`
- Test: `client/test/longpress.test.ts`

**Interfaces:**
- Produces:
  - `function isTouchDevice(): boolean` - `matchMedia("(pointer: coarse)").matches` guarded for non-browser.
  - `function useLongPress(onLongPress: () => void, ms?: number): { onTouchStart: () => void; onTouchEnd: () => void; onTouchMove: () => void }` - fires `onLongPress` after `ms` (default 450) unless touch ends/moves first.

- [ ] **Step 1: Write the failing test (timer logic via a pure helper)**

Extract the timing into a pure, testable controller:

```ts
// client/test/longpress.test.ts
import { describe, it, expect, vi } from "vitest";
import { makeLongPressController } from "../src/lib/longpress.js";

describe("long-press controller", () => {
  it("fires after the delay", () => {
    vi.useFakeTimers();
    const cb = vi.fn();
    const c = makeLongPressController(cb, 450);
    c.start(); vi.advanceTimersByTime(450);
    expect(cb).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
  it("cancels on early end", () => {
    vi.useFakeTimers();
    const cb = vi.fn();
    const c = makeLongPressController(cb, 450);
    c.start(); vi.advanceTimersByTime(200); c.cancel(); vi.advanceTimersByTime(400);
    expect(cb).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ~/Projects/sotto/client && npx vitest run test/longpress.test.ts`
Expected: FAIL - module not found.

- [ ] **Step 3: Implement**

```ts
// client/src/lib/longpress.ts
export function makeLongPressController(onLongPress: () => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const cancel = () => { if (timer) { clearTimeout(timer); timer = null; } };
  return {
    start() { cancel(); timer = setTimeout(() => { timer = null; onLongPress(); }, ms); },
    cancel
  };
}

export function isTouchDevice(): boolean {
  try { return typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches; }
  catch { return false; }
}

export function useLongPress(onLongPress: () => void, ms = 450) {
  const c = makeLongPressController(onLongPress, ms);
  return {
    onTouchStart: () => c.start(),
    onTouchEnd: () => c.cancel(),
    onTouchMove: () => c.cancel()
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd ~/Projects/sotto/client && npx vitest run test/longpress.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
cd ~/Projects/sotto && git add client/src/lib/longpress.ts client/test/longpress.test.ts && git commit -m "Add long-press controller + hook for touch context actions"
```

---

### Task 7: Wire long-press action sheet into ChatView

**Files:**
- Modify: `client/src/ui/ChatView.tsx`

**Interfaces:**
- Consumes: `useLongPress`, `isTouchDevice` from Task 6.
- Produces: on touch, a long-press on a message opens the existing `reactFor` action region (react bar + reply/pin) as a bottom action sheet; the hover `.msg-tools` stay for pointer devices.

- [ ] **Step 1: Import the hook**

In `client/src/ui/ChatView.tsx`, add to imports:

```ts
import { useLongPress, isTouchDevice } from "../lib/longpress.js";
```

- [ ] **Step 2: Add a per-view touch flag and a sheet target**

Near the other `useState` calls in `ChatView`, add:

```ts
  const touch = isTouchDevice();
  const [sheetFor, setSheetFor] = useState<ChatMessage | null>(null);
```

- [ ] **Step 3: Attach long-press to each message bubble**

In the message map, on the `<div className={`row ...`}>` element wrap, add a long-press handler that opens the sheet. Inside the `.map`, before `return (`, add:

```ts
          const lp = touch ? useLongPress(() => setSheetFor(m), 450) : null;
```

Note: because hooks cannot be called conditionally inside a loop, instead compute the handlers without a hook. Replace the above with direct controller usage:

```ts
          const lpHandlers = touch ? {
            onTouchStart: () => { (window as any).__lpT = setTimeout(() => setSheetFor(m), 450); },
            onTouchEnd: () => clearTimeout((window as any).__lpT),
            onTouchMove: () => clearTimeout((window as any).__lpT)
          } : {};
```

Then spread `{...lpHandlers}` onto the `.bubble-wrap` div.

- [ ] **Step 4: Render the action sheet**

After the `{typingNames.length > 0 && ...}` block and before `<div ref={endRef} />`, add a touch-only sheet:

```tsx
        {sheetFor && (
          <div className="sheet-backdrop" onClick={() => setSheetFor(null)}>
            <div className="action-sheet" onClick={e => e.stopPropagation()}>
              <div className="sheet-reactions">
                {QUICK.map(e => <button key={e} onClick={() => { toggleReaction(sheetFor, e); setSheetFor(null); }}>{e}</button>)}
              </div>
              <button className="sheet-row" onClick={() => { setReplyTo(sheetFor); setSheetFor(null); taRef.current?.focus(); }}><IconReply size={18} /> Reply</button>
              <button className="sheet-row" onClick={() => { togglePin(sheetFor); setSheetFor(null); }}><IconPin size={18} /> {pinnedIds.includes(sheetFor.id) ? "Unpin" : "Pin"}</button>
              <button className="sheet-row cancel" onClick={() => setSheetFor(null)}>Cancel</button>
            </div>
          </div>
        )}
```

- [ ] **Step 5: Type-check**

Run: `cd ~/Projects/sotto/client && npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
cd ~/Projects/sotto && git add client/src/ui/ChatView.tsx && git commit -m "Add long-press action sheet for message actions on touch"
```

---

### Task 8: Apply keyboard inset to the composer

**Files:**
- Modify: `client/src/ui/ChatView.tsx`

**Interfaces:**
- Consumes: `useViewportInset` from Task 5.

- [ ] **Step 1: Import and use the hook**

In `client/src/ui/ChatView.tsx` add import:

```ts
import { useViewportInset } from "../lib/viewport.js";
```

and inside the component:

```ts
  const kbInset = useViewportInset();
```

- [ ] **Step 2: Lift the chat container by the inset**

On the root `<div className={`chat ...`}>`, add a style that applies the inset as bottom padding so the composer rides above the keyboard:

```tsx
    <div className={`chat ${secret ? "secret-mode" : ""}`} style={{ paddingBottom: kbInset }}>
```

- [ ] **Step 3: Keep the thread pinned to bottom when the keyboard opens**

Add an effect after the existing scroll effects:

```ts
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "auto" }); }, [kbInset]);
```

- [ ] **Step 4: Type-check + tests**

Run: `cd ~/Projects/sotto/client && npx tsc --noEmit && npx vitest run`
Expected: no type errors; all tests pass.

- [ ] **Step 5: Commit**

```bash
cd ~/Projects/sotto && git add client/src/ui/ChatView.tsx && git commit -m "Lift composer above the on-screen keyboard via viewport inset"
```

---

### Task 9: Mobile-first CSS rebuild

**Files:**
- Modify: `client/src/ui/styles.css`

**Interfaces:** none (visual). This task restyles; it must not change DOM structure beyond classes already added in Tasks 7-8 (`sheet-backdrop`, `action-sheet`, `sheet-reactions`, `sheet-row`).

- [ ] **Step 1: Add safe-area + base mobile rules**

At the end of `client/src/ui/styles.css`, add a mobile layer. (Desktop rules above are unchanged; these scope to `max-width: 720px` and add safe-area + touch sizing.)

```css
/* ---- Mobile-first layer ---- */
:root { --safe-b: env(safe-area-inset-bottom, 0px); --safe-t: env(safe-area-inset-top, 0px); }

@media (max-width: 720px) {
  .shell { grid-template-columns: 1fr; position: relative; overflow: hidden; }

  /* List and chat become full-screen sliding panes. */
  .sidebar, .main { height: 100dvh; }
  .shell.show-list .main { transform: translateX(100%); }
  .shell.show-chat .main { transform: translateX(0); }
  .main { position: absolute; inset: 0; transition: transform 0.28s var(--ease); will-change: transform; z-index: 2; }
  .shell.show-list .sidebar { transform: translateX(0); }
  .shell.show-chat .sidebar { transform: translateX(-12%); }
  .sidebar { transition: transform 0.28s var(--ease); }

  .side-head { padding-top: calc(12px + var(--safe-t)); }
  .chat-head { padding-top: calc(10px + var(--safe-t)); }

  /* Comfortable touch targets. */
  .icon-btn, .ghost-btn, .compose-icon, .send-btn, .back-btn { min-width: 44px; min-height: 44px; }
  .peer-row { min-height: 64px; }

  /* Composer anchored, safe-area aware. */
  .composer { padding: 10px 12px calc(10px + var(--safe-b)); gap: 8px; }
  .composer > input, .compose-input { font-size: 16px; }  /* 16px stops iOS zoom-on-focus */

  /* Readability: lift muted/meta text off the floor. */
  .peer-last { font-size: 13.5px; }
  .bubble-text { font-size: 15px; line-height: 1.45; }
  .chat-status { font-size: 12.5px; }

  /* Hover-only tools are hidden on touch; the action sheet replaces them. */
  .msg-tools { display: none; }
}

/* Action sheet (touch context menu) */
.sheet-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.45); z-index: 50; display: flex; align-items: flex-end; animation: fade 0.15s var(--ease); }
.action-sheet { width: 100%; background: var(--panel); border-top-left-radius: 18px; border-top-right-radius: 18px; padding: 8px 10px calc(10px + var(--safe-b)); box-shadow: 0 -8px 30px rgba(0,0,0,0.3); animation: sheet-up 0.22s var(--ease); }
.sheet-reactions { display: flex; justify-content: space-around; padding: 10px 4px; border-bottom: 1px solid var(--line-soft); }
.sheet-reactions button { font-size: 26px; background: none; border: 0; padding: 6px; cursor: pointer; }
.sheet-row { display: flex; align-items: center; gap: 12px; width: 100%; background: none; border: 0; color: var(--fg); font-size: 16px; padding: 14px 12px; text-align: left; cursor: pointer; }
.sheet-row.cancel { justify-content: center; color: var(--muted); font-weight: 600; }
@keyframes sheet-up { from { transform: translateY(100%); } to { transform: translateY(0); } }
@keyframes fade { from { opacity: 0; } to { opacity: 1; } }
```

- [ ] **Step 2: Build the client to confirm CSS + TS compile**

Run: `cd ~/Projects/sotto/client && npm run build`
Expected: build succeeds.

- [ ] **Step 3: Commit**

```bash
cd ~/Projects/sotto && git add client/src/ui/styles.css && git commit -m "Mobile-first CSS: sliding panes, safe-area, touch targets, action sheet"
```

---

### Task 10: Manual mobile verification + desktop polish pass

**Files:**
- Modify: `client/src/ui/styles.css` (only if issues are found)

- [ ] **Step 1: Verify on a mobile viewport**

Start the app. In Chrome DevTools device mode (or a real phone), as a logged-in user:
- List ⇄ chat slides smoothly; back button returns to the list.
- Focus the composer: the input rides above the on-screen keyboard; the latest messages stay visible.
- Long-press a message: the action sheet opens; react / reply / pin / cancel all work.
- All header and composer controls are easily tappable (>=44px); text is readable (no tiny muted strings).
- Safe areas respected on a notched profile (e.g. iPhone 14).

- [ ] **Step 2: Verify desktop is unchanged or better**

At desktop width: two-pane grid intact, hover message tools work, nothing regressed.

- [ ] **Step 3: Fix any issues found, then re-build**

Run: `cd ~/Projects/sotto/client && npm run build`
Expected: success.

- [ ] **Step 4: Final full test run**

Run: `cd ~/Projects/sotto && npm --workspace client test && npm --workspace server test`
Expected: all pass.

- [ ] **Step 5: Commit any fixes**

```bash
cd ~/Projects/sotto && git add -A && git commit -m "Polish mobile + desktop after verification"
```

---

## Self-Review Notes

- **Spec coverage:** persistence (Tasks 1-4), secret exclusion + TTL (Task 1), media bytes (Tasks 1,3), mobile layout/keyboard/touch/safe-area (Tasks 5-9), desktop polish (Task 10). All spec sections mapped.
- **Type consistency:** `Snapshot`, `StoredMessage`, `PersistInput`, `DecodedSnapshot`, `requestPersist`, `ChatMessage.bytes` defined once and reused consistently.
- **Known constraint:** Task 7 avoids calling `useLongPress` inside the message loop (React hook rule); it uses inline timer handlers instead. The `useLongPress`/`makeLongPressController` from Task 6 remain unit-tested and usable for single-element cases.
