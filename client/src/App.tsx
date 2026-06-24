import { useEffect, useMemo, useRef, useState } from "react";
import { StoreContext, type StoreState, type ChatMessage } from "./store.js";
import type { Session } from "./api.js";
import { ready } from "./crypto.js";
import { loadSession, saveSession, clearSession } from "./lib/session.js";
import { Login } from "./ui/Login.js";
import { Register } from "./ui/Register.js";
import { ChatList } from "./ui/ChatList.js";

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [booting, setBooting] = useState(true);
  const [authView, setAuthView] = useState<"login" | "register">("register");

  // Collections survive auth-view re-renders; they reset when identity changes.
  const collections = useRef({
    partnerKeys: new Map<string, string>(),
    messages: new Map<string, ChatMessage[]>(),
    unread: new Map<string, number>(),
    online: new Set<string>(),
    typing: new Set<string>()
  });

  useEffect(() => {
    // libsodium must be ready before a restored private key can be used.
    ready.then(() => { setSession(loadSession()); setBooting(false); });
  }, []);

  function setAndPersist(s: Session | null) {
    if (s) saveSession(s); else clearSession();
    if (!s) {
      collections.current = {
        partnerKeys: new Map(), messages: new Map(), unread: new Map(),
        online: new Set(), typing: new Set()
      };
    }
    setSession(s);
  }

  const state: StoreState = useMemo(() => ({
    session, logout: () => setAndPersist(null), ...collections.current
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
