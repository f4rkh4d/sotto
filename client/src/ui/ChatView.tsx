import { useEffect, useRef, useState } from "react";
import { useStore } from "../store.js";
import { encryptMessage } from "../crypto.js";
import { clockTime, secondsLeft, dayLabel } from "../lib/time.js";
import type { WsClient } from "../api.js";
import { Avatar } from "./Avatar.js";
import { IconLock, IconLockOpen, IconShield, IconSend, IconTimer, IconCheck, IconChecks } from "./icons.js";

const TTLS = [{ label: "Off", v: 0 }, { label: "10s", v: 10 }, { label: "1m", v: 60 }, { label: "1h", v: 3600 }, { label: "1d", v: 86400 }];

export function ChatView({ peer, ws, peerKey, onChange, onVerify }:
  { peer: string; ws: WsClient; peerKey: string; onChange: () => void; onVerify: () => void }) {
  const store = useStore(); const session = store.session!;
  const [text, setText] = useState(""); const [ttl, setTtl] = useState(0); const [secret, setSecret] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const lastTyped = useRef(0);
  const [, tick] = useState(0);

  // Re-render every second so countdowns advance and expired messages drop out.
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(t); }, []);

  const now = Date.now();
  const all = (store.messages.get(peer) ?? []).filter(m => !m.expiresAt || m.expiresAt > now);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [all.length, store.typing.has(peer)]);

  function emitTyping() {
    const t = Date.now();
    if (t - lastTyped.current > 1500) { lastTyped.current = t; ws.sendTyping(peer); }
  }

  function send() {
    const body = text.trim(); if (!body) return;
    const enc = encryptMessage(body, peerKey, session.privateKey);
    const effTtl = secret ? (ttl || 30) : ttl;
    const id = crypto.randomUUID();
    if (secret) ws.sendSecret(peer, enc.ciphertext, enc.nonce, effTtl);
    else ws.sendMessage(peer, enc.ciphertext, enc.nonce, effTtl, id);
    const list = store.messages.get(peer) ?? [];
    list.push({
      id, from: session.username, to: peer, text: body, mine: true,
      secret, expiresAt: effTtl > 0 ? now + effTtl * 1000 : null, createdAt: now,
      status: secret ? undefined : "sent"
    });
    store.messages.set(peer, list); setText(""); onChange();
  }

  return (
    <div className={`chat ${secret ? "secret-mode" : ""}`}>
      <header className="chat-head">
        <div className="chat-who">
          <Avatar seed={peerKey} size={36} online={store.online.has(peer)} />
          <div>
            <div className="chat-name">@{peer}</div>
            <div className="chat-status">
              {store.typing.has(peer) ? <span className="typing-text">typing…</span>
                : store.online.has(peer) ? "online" : "offline"}
            </div>
          </div>
        </div>
        <div className="chat-actions">
          <button className="ghost-btn" onClick={onVerify} title="Verify safety number"><IconShield size={16} /> Verify</button>
          <button className={`ghost-btn ${secret ? "on" : ""}`} onClick={() => setSecret(s => !s)}>
            {secret ? <IconLock size={16} /> : <IconLockOpen size={16} />} {secret ? "Secret" : "Secret off"}
          </button>
        </div>
      </header>

      {secret && (
        <div className="secret-banner">
          <IconLock size={15} /> Secret chat: messages relay only while you are both online, are never stored,
          and erase themselves. Screenshots are not protected.
        </div>
      )}

      <div className="messages">
        {all.length === 0 && (
          <div className="thread-empty">
            <Avatar seed={peerKey} size={56} />
            <p>This is the start of your conversation with @{peer}.</p>
            <span>Everything you send is encrypted to their key alone.</span>
          </div>
        )}
        {all.map((m, i) => {
          const prev = all[i - 1];
          const grouped = prev && prev.mine === m.mine && m.createdAt - prev.createdAt < 60_000;
          const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
          return (
            <div key={m.id}>
              {newDay && <div className="day-sep"><span>{dayLabel(m.createdAt)}</span></div>}
              <div className={`row ${m.mine ? "mine" : "theirs"} ${grouped && !newDay ? "grouped" : ""}`}>
                <div className={`bubble ${m.secret ? "secret" : ""}`}>
                  <span className="bubble-text">{m.text}</span>
                  <span className="bubble-meta">
                    {m.expiresAt && <span className="countdown"><IconTimer size={12} /> {secondsLeft(m.expiresAt, now)}s</span>}
                    <span className="bubble-time">{clockTime(m.createdAt)}</span>
                    {m.mine && m.status && (m.status === "delivered"
                      ? <IconChecks size={14} className="tick done" />
                      : <IconCheck size={14} className="tick" />)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
        {store.typing.has(peer) && (
          <div className="row theirs">
            <div className="bubble typing-bubble"><span /><span /><span /></div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <footer className="composer">
        <label className="ttl-select" title="Disappearing timer">
          <IconTimer size={16} />
          <select value={ttl} onChange={e => setTtl(Number(e.target.value))}>
            {TTLS.map(t => <option key={t.v} value={t.v}>{t.label}</option>)}
          </select>
        </label>
        <input
          value={text} placeholder={secret ? "Secret message" : `Message @${peer}`}
          onChange={e => { setText(e.target.value); emitTyping(); }}
          onKeyDown={e => { if (e.key === "Enter") send(); }}
        />
        <button className="send-btn" onClick={send} disabled={!text.trim()} aria-label="Send"><IconSend size={18} /></button>
      </footer>
    </div>
  );
}
