import { useEffect, useMemo, useRef, useState, lazy, Suspense } from "react";
import { StoreContext, type StoreState, type ChatMessage } from "./store.js";
import { type Session, saveProfile } from "./api.js";
import { ready } from "./crypto.js";
import { loadSession, saveSession, clearSession } from "./lib/session.js";
import { loadSnapshot, decodeSnapshot, rehydrateMedia, createDebouncedSaver, clearSnapshot, type PersistInput } from "./lib/persist.js";
import { bytesToObjectUrl } from "./lib/image.js";
import type { Group } from "./store.js";
import { Login } from "./ui/Login.js";
import { Register } from "./ui/Register.js";
// The chat UI (and everything it pulls in) loads only after auth.
const ChatList = lazy(() => import("./ui/ChatList.js").then(m => ({ default: m.ChatList })));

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
    typing: new Map<string, Set<string>>(),
    accepted: new Set<string>(),
    pendingOut: new Set<string>(),
    drafts: new Map<string, string>()
  };
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [booting, setBooting] = useState(true);
  const [authView, setAuthView] = useState<"login" | "register">("register");

  // Collections survive auth-view re-renders; they reset when identity changes.
  const collections = useRef(freshCollections());
  const saver = useRef<((input: PersistInput) => void) | null>(null);

  function persistInput(): PersistInput {
    const c = collections.current;
    return {
      messages: c.messages, groups: c.groups, partnerKeys: c.partnerKeys,
      profiles: c.profiles, pinned: c.pinned, reactions: c.reactions, unread: c.unread,
      accepted: c.accepted, pendingOut: c.pendingOut, drafts: c.drafts
    };
  }
  function requestPersist() {
    if (session && saver.current) saver.current(persistInput());
  }

  useEffect(() => {
    // libsodium must be ready before a restored private key can be used.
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
          c.accepted = decoded.accepted; c.pendingOut = decoded.pendingOut;
          c.drafts = decoded.drafts;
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
        : <Suspense fallback={<div className="boot"><div className="mark">sotto</div></div>}><ChatList /></Suspense>}
    </StoreContext.Provider>
  );
}
