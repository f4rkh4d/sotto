import { useEffect, useRef, useState } from "react";
import { useStore } from "../store.js";
import { encryptMessage } from "../crypto.js";
import type { WsClient } from "../api.js";
import { SecretChat } from "./SecretChat.js";

const TTLS = [{ label: "off", v: 0 }, { label: "10s", v: 10 }, { label: "1m", v: 60 }, { label: "1h", v: 3600 }];

export function ChatView({ peer, ws, onChange }: { peer: string; ws: WsClient; onChange: () => void }) {
  const store = useStore(); const session = store.session!;
  const [text, setText] = useState(""); const [ttl, setTtl] = useState(0); const [secret, setSecret] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const msgs = (store.messages.get(peer) ?? []).filter(m => !m.expiresAt || m.expiresAt > Date.now());

  // tick to drop expired messages from view
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick(n => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs.length]);

  function send() {
    const body = text.trim(); if (!body) return;
    const pub = store.partnerKeys.get(peer)!;
    const enc = encryptMessage(body, pub, session.privateKey);
    const effTtl = secret ? (ttl || 30) : ttl;
    if (secret) ws.sendSecret(peer, enc.ciphertext, enc.nonce, effTtl);
    else ws.sendMessage(peer, enc.ciphertext, enc.nonce, effTtl);
    const list = store.messages.get(peer) ?? [];
    list.push({
      id: crypto.randomUUID(), from: session.username, to: peer, text: body, mine: true,
      secret, expiresAt: effTtl > 0 ? Date.now() + effTtl * 1000 : null, createdAt: Date.now()
    });
    store.messages.set(peer, list); setText(""); onChange();
  }

  return (
    <div className={`chat ${secret ? "secret-mode" : ""}`}>
      <header className="chat-head">
        <span className="peer">
          <span className={`dot ${store.online.has(peer) ? "online" : ""}`} /> @{peer}
        </span>
        <button className={secret ? "secret on" : "secret"} onClick={() => setSecret(s => !s)}>
          {secret ? "🔒 Secret on" : "Secret chat"}
        </button>
      </header>
      {secret && <SecretChat />}
      <div className="messages">
        {msgs.map(m => (
          <div key={m.id} className={`msg ${m.mine ? "mine" : "theirs"} ${m.secret ? "secret" : ""}`}>
            <span className="body">{m.text}</span>
            {m.expiresAt && <span className="ttl" title="disappears">⏲</span>}
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <footer className="composer">
        <select value={ttl} onChange={e => setTtl(Number(e.target.value))} title="disappearing timer">
          {TTLS.map(t => <option key={t.v} value={t.v}>⏲ {t.label}</option>)}
        </select>
        <input value={text} placeholder={secret ? "Secret message…" : "Message"} onChange={e => setText(e.target.value)}
               onKeyDown={e => e.key === "Enter" && send()} />
        <button onClick={send}>Send</button>
      </footer>
    </div>
  );
}
