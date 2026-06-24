import { useEffect, useRef, useState } from "react";
import { useStore, type Conv, type ChatMessage } from "../store.js";
import { encryptMessage, sealBlob, wrapKeyFor } from "../crypto.js";
import { fileToEncodedImage, bytesToObjectUrl } from "../lib/image.js";
import { clockTime, secondsLeft, dayLabel } from "../lib/time.js";
import type { WsClient } from "../api.js";
import { Avatar } from "./Avatar.js";
import {
  IconLock, IconLockOpen, IconShield, IconSend, IconTimer, IconCheck, IconChecks, IconImage, IconUsers, IconBack
} from "./icons.js";

const TTLS = [{ label: "Off", v: 0 }, { label: "10s", v: 10 }, { label: "1m", v: 60 }, { label: "1h", v: 3600 }, { label: "1d", v: 86400 }];

export function ChatView({ conv, ws, onChange, onVerify, onBack }:
  { conv: Conv; ws: WsClient; onChange: () => void; onVerify: () => void; onBack: () => void }) {
  const store = useStore(); const session = store.session!;
  const [text, setText] = useState(""); const [ttl, setTtl] = useState(0); const [secret, setSecret] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastTyped = useRef(0);
  const [, tick] = useState(0);

  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(t); }, []);

  const isGroup = conv.kind === "group";
  const title = isGroup ? conv.group.name : "@" + conv.peer;
  const avatarSeed = isGroup ? "group:" + conv.id : (conv as any).peerKey;
  const recipients = isGroup ? conv.group.members.filter(m => m !== session.username) : [(conv as any).peer as string];
  const typingSet = store.typing.get(conv.id) ?? new Set<string>();

  const now = Date.now();
  const all = (store.messages.get(conv.id) ?? []).filter(m => !m.expiresAt || m.expiresAt > now);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [all.length, typingSet.size]);

  function emitTyping() {
    const t = Date.now();
    if (t - lastTyped.current > 1500) {
      lastTyped.current = t;
      for (const r of recipients) ws.sendTyping(r, isGroup ? conv.id : undefined);
    }
  }

  function pushLocal(m: Omit<ChatMessage, "to" | "from" | "mine">) {
    const list = store.messages.get(conv.id) ?? [];
    list.push({ ...m, from: session.username, to: conv.id, mine: true });
    store.messages.set(conv.id, list); onChange();
  }

  function sendText() {
    const body = text.trim(); if (!body) return;
    const effTtl = secret ? (ttl || 30) : ttl;
    const id = crypto.randomUUID();
    for (const r of recipients) {
      const key = store.partnerKeys.get(r); if (!key) continue;
      const enc = encryptMessage(body, key, session.privateKey);
      const payload = {
        to: r, ciphertext: enc.ciphertext, nonce: enc.nonce, ttl: effTtl,
        id: recipients.length > 1 ? `${id}#${r}` : id,
        groupId: isGroup ? conv.id.slice(2) : undefined, groupName: isGroup ? conv.group.name : undefined
      };
      if (secret) ws.sendSecret(payload); else ws.send(payload);
    }
    pushLocal({
      id, text: body, kind: "text", secret,
      expiresAt: effTtl > 0 ? now + effTtl * 1000 : null, createdAt: now,
      status: secret ? undefined : "sent"
    });
    setText("");
  }

  async function sendImage(file: File) {
    let img;
    try { img = await fileToEncodedImage(file); }
    catch (e: any) { alert(e.message); return; }
    const sealed = sealBlob(img.bytes);
    const effTtl = secret ? (ttl || 30) : ttl;
    const id = crypto.randomUUID();
    for (const r of recipients) {
      const key = store.partnerKeys.get(r); if (!key) continue;
      const wrapped = wrapKeyFor(sealed.key, key, session.privateKey);
      const payload = {
        to: r, kind: "image" as const, ciphertext: sealed.ciphertext, nonce: sealed.nonce,
        keyCipher: wrapped.keyCipher, keyNonce: wrapped.keyNonce, mime: img.mime, ttl: effTtl,
        id: recipients.length > 1 ? `${id}#${r}` : id,
        groupId: isGroup ? conv.id.slice(2) : undefined, groupName: isGroup ? conv.group.name : undefined
      };
      if (secret) ws.sendSecret(payload); else ws.send(payload);
    }
    pushLocal({
      id, text: "", kind: "image", imageUrl: bytesToObjectUrl(img.bytes, img.mime), mime: img.mime,
      secret, expiresAt: effTtl > 0 ? now + effTtl * 1000 : null, createdAt: now,
      status: secret ? undefined : "sent"
    });
  }

  function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (f) sendImage(f); e.target.value = "";
  }

  const typingNames = [...typingSet];

  return (
    <div className={`chat ${secret ? "secret-mode" : ""}`}>
      <header className="chat-head">
        <div className="chat-who">
          <button className="back-btn" onClick={onBack} aria-label="Back"><IconBack size={20} /></button>
          {isGroup
            ? <span className="group-ava"><IconUsers size={18} /></span>
            : <Avatar seed={avatarSeed} size={36} online={store.online.has((conv as any).peer)} />}
          <div>
            <div className="chat-name">{title}</div>
            <div className="chat-status">
              {typingNames.length
                ? <span className="typing-text">{isGroup ? `${typingNames[0]} is typing…` : "typing…"}</span>
                : isGroup ? `${conv.group.members.length} members`
                : store.online.has((conv as any).peer) ? "online" : "offline"}
            </div>
          </div>
        </div>
        <div className="chat-actions">
          {!isGroup && <button className="ghost-btn" onClick={onVerify} title="Verify safety number"><IconShield size={16} /> <span className="btn-label">Verify</span></button>}
          {!isGroup && (
            <button className={`ghost-btn ${secret ? "on" : ""}`} onClick={() => setSecret(s => !s)} title="Secret chat">
              {secret ? <IconLock size={16} /> : <IconLockOpen size={16} />} <span className="btn-label">{secret ? "Secret" : "Secret off"}</span>
            </button>
          )}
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
            {isGroup ? <span className="group-ava lg"><IconUsers size={26} /></span> : <Avatar seed={avatarSeed} size={56} />}
            <p>{isGroup ? `${conv.group.name} - ${conv.group.members.length} members` : `This is the start of your conversation with @${(conv as any).peer}.`}</p>
            <span>Everything you send is encrypted to {isGroup ? "each member" : "their"} key{isGroup ? "s" : " alone"}.</span>
          </div>
        )}
        {all.map((m, i) => {
          const prev = all[i - 1];
          const grouped = prev && prev.mine === m.mine && prev.from === m.from && m.createdAt - prev.createdAt < 60_000;
          const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
          const showSender = isGroup && !m.mine && (!grouped || newDay);
          return (
            <div key={m.id}>
              {newDay && <div className="day-sep"><span>{dayLabel(m.createdAt)}</span></div>}
              <div className={`row ${m.mine ? "mine" : "theirs"} ${grouped && !newDay ? "grouped" : ""}`}>
                {isGroup && !m.mine && (
                  <span className="row-ava">{(!grouped || newDay) ? <Avatar seed={store.partnerKeys.get(m.from) ?? m.from} size={28} /> : null}</span>
                )}
                <div className={`bubble ${m.secret ? "secret" : ""} ${m.kind === "image" ? "has-image" : ""}`}>
                  {showSender && <span className="bubble-sender">@{m.from}</span>}
                  {m.kind === "image" && m.imageUrl && <img className="bubble-img" src={m.imageUrl} alt="" loading="lazy" />}
                  {m.text && <span className="bubble-text">{m.text}</span>}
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
        {typingNames.length > 0 && (
          <div className="row theirs">
            <div className="bubble typing-bubble"><span /><span /><span /></div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <footer className="composer">
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPickFile} />
        <button className="compose-icon" title="Send image" onClick={() => fileRef.current?.click()}><IconImage size={18} /></button>
        <label className="ttl-select" title="Disappearing timer">
          <IconTimer size={16} />
          <select value={ttl} onChange={e => setTtl(Number(e.target.value))}>
            {TTLS.map(t => <option key={t.v} value={t.v}>{t.label}</option>)}
          </select>
        </label>
        <textarea
          className="compose-input" rows={1} value={text} placeholder={secret ? "Secret message" : `Message ${title}`}
          onChange={e => { setText(e.target.value); emitTyping(); }}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendText(); } }}
        />
        <button className="send-btn" onClick={sendText} disabled={!text.trim()} aria-label="Send"><IconSend size={18} /></button>
      </footer>
    </div>
  );
}
