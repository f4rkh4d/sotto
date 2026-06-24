import { useEffect, useRef, useState } from "react";
import { useStore } from "../store.js";
import { WsClient, fetchPublicKey } from "../api.js";
import { decryptMessage } from "../crypto.js";
import { ChatView } from "./ChatView.js";
import type { WsFrame } from "../../../shared/types.js";

export function ChatList() {
  const store = useStore();
  const session = store.session!;
  const [peer, setPeer] = useState<string>("");
  const [active, setActive] = useState<string | null>(null);
  const [, force] = useState(0);
  const wsRef = useRef<WsClient | null>(null);

  useEffect(() => {
    const ws = new WsClient(session.jwt);
    wsRef.current = ws;
    ws.onFrame(async (f: WsFrame) => {
      if (f.t === "presence") {
        if (f.online) store.online.add(f.username); else store.online.delete(f.username);
        force(n => n + 1);
      }
      if (f.t === "message" || f.t === "secret") {
        const from = f.from!;
        if (!store.partnerKeys.has(from)) {
          try { store.partnerKeys.set(from, (await fetchPublicKey(from)).publicKey); } catch { return; }
        }
        let text = "(cannot decrypt)";
        try { text = decryptMessage(f.ciphertext, f.nonce, store.partnerKeys.get(from)!, session.privateKey); } catch {}
        const list = store.messages.get(from) ?? [];
        list.push({
          id: (f as any).id ?? crypto.randomUUID(), from, to: session.username, text,
          mine: false, secret: f.t === "secret",
          expiresAt: f.ttl > 0 ? Date.now() + f.ttl * 1000 : null, createdAt: Date.now()
        });
        store.messages.set(from, list); force(n => n + 1);
      }
    });
    ws.connect();
    // ws lives for the session lifetime
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openPeer() {
    const name = peer.trim(); if (!name || name === session.username) return;
    if (!store.partnerKeys.has(name)) {
      try { store.partnerKeys.set(name, (await fetchPublicKey(name)).publicKey); }
      catch { alert("user not found"); return; }
    }
    if (!store.messages.has(name)) store.messages.set(name, []);
    setActive(name); setPeer("");
  }

  const peers = [...store.messages.keys()];

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="me">
          <span className="dot online" /> @{session.username}
        </div>
        <div className="newchat">
          <input placeholder="@username" value={peer}
                 onChange={e => setPeer(e.target.value)} onKeyDown={e => e.key === "Enter" && openPeer()} />
          <button onClick={openPeer}>Open</button>
        </div>
        <ul className="peers">
          {peers.length === 0 && <li className="hint">No conversations yet. Open one above.</li>}
          {peers.map(u => (
            <li key={u} className={u === active ? "active" : ""} onClick={() => setActive(u)}>
              <span className={`dot ${store.online.has(u) ? "online" : ""}`} /> @{u}
            </li>
          ))}
        </ul>
        <div className="foot">Server sees only ciphertext.</div>
      </aside>
      <main className="main">
        {active && wsRef.current
          ? <ChatView peer={active} ws={wsRef.current} onChange={() => force(n => n + 1)} />
          : <div className="empty"><div className="mark big">shepot</div><p>Pick a conversation, or start one.</p></div>}
      </main>
    </div>
  );
}
