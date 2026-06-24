import { useMemo, useState } from "react";
import { StoreContext, type StoreState, type ChatMessage } from "./store.js";
import type { Session } from "./api.js";
import { Login } from "./ui/Login.js";
import { Register } from "./ui/Register.js";
import { ChatList } from "./ui/ChatList.js";

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authView, setAuthView] = useState<"login" | "register">("register");
  const state: StoreState = useMemo(() => ({
    session, setSession,
    partnerKeys: new Map<string, string>(),
    messages: new Map<string, ChatMessage[]>(),
    online: new Set<string>()
  }), [session]);

  return (
    <StoreContext.Provider value={state}>
      {!session
        ? (authView === "register"
            ? <Register onSwitch={() => setAuthView("login")} />
            : <Login onSwitch={() => setAuthView("register")} />)
        : <ChatList />}
    </StoreContext.Provider>
  );
}
