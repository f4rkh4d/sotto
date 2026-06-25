import { useEffect, useMemo, useRef, useState } from "react";
import { StoreContext, type StoreState, type ChatMessage } from "./store.js";
import { type Session, saveProfile } from "./api.js";
import { ready } from "./crypto.js";
import { loadSession, saveSession, clearSession } from "./lib/session.js";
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

  // Collections survive auth-view re-renders; they reset when identity changes.
  const collections = useRef(freshCollections());

  useEffect(() => {
    // libsodium must be ready before a restored private key can be used.
    ready.then(() => { setSession(loadSession()); setBooting(false); });
  }, []);

  function setAndPersist(s: Session | null) {
    if (s) saveSession(s); else clearSession();
    if (!s) collections.current = freshCollections();
    setSession(s);
  }

  function updateProfile(style: string, accent: number) {
    if (!session) return;
    setAndPersist({ ...session, genStyle: style, genAccent: accent });
    saveProfile(session.jwt, style, accent).catch(() => { /* best effort */ });
  }

  const state: StoreState = useMemo(() => ({
    session, logout: () => setAndPersist(null), updateProfile, ...collections.current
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
