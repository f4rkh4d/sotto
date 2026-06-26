import { useEffect, useMemo, useRef, useState } from "react";
import { useStore, type Conv, type ChatMessage } from "../store.js";
import { encryptMessage, sealBlob, wrapKeyFor } from "../crypto.js";
import { fileToEncodedImage, bytesToObjectUrl } from "../lib/image.js";
import { readAttachment, packNamed, formatBytes } from "../lib/file.js";
import { clockTime, secondsLeft, dayLabel } from "../lib/time.js";
import { VoiceRecorder, formatDuration } from "../lib/voice.js";
import type { WsClient } from "../api.js";
import { isTouchDevice } from "../lib/longpress.js";
import { useViewportInset } from "../lib/viewport.js";
import { Avatar } from "./Avatar.js";
import { VoiceBubble } from "./VoiceBubble.js";
import {
  IconLock, IconLockOpen, IconShield, IconSend, IconTimer, IconCheck, IconChecks,
  IconImage, IconUsers, IconBack, IconReply, IconSmile, IconClose, IconMic, IconTrash,
  IconPin, IconSearch, IconChevUp, IconChevDown, IconPhone, IconCopy, IconPencil,
  IconPaperclip, IconFile, IconDownload
} from "./icons.js";

function highlight(text: string, q: string): (string | JSX.Element)[] {
  if (!q) return [text];
  const out: (string | JSX.Element)[] = [];
  const lower = text.toLowerCase(), ql = q.toLowerCase();
  let i = 0, k = 0;
  while (i < text.length) {
    const idx = lower.indexOf(ql, i);
    if (idx < 0) { out.push(text.slice(i)); break; }
    if (idx > i) out.push(text.slice(i, idx));
    out.push(<mark key={k++}>{text.slice(idx, idx + q.length)}</mark>);
    i = idx + q.length;
  }
  return out;
}

const TTLS = [{ label: "Off", v: 0 }, { label: "10s", v: 10 }, { label: "1m", v: 60 }, { label: "1h", v: 3600 }, { label: "1d", v: 86400 }];
const QUICK = ["❤️", "👍", "😂", "🔥", "😮", "😢", "🙏", "🎉"];
const PICKER = ["😀","😂","🥹","😍","😎","🤔","😴","😭","😡","👍","👎","🙏","👏","🙌","🔥","✨","❤️","🧡","💜","💙","💚","🤍","🎉","🎁","✅","❌","⚡","💡","📎","📷","🎧","🍕","☕","🌙","⭐","💯","👀","🤝","🫶","🤯"];

export function ChatView({ conv, ws, onChange, onVerify, onBack, onCall, isRequest, pendingAccept, onAccept, onDecline, unreadAt = 0 }:
  { conv: Conv; ws: WsClient; onChange: () => void; onVerify: () => void; onBack: () => void; onCall: (peer: string) => void;
    isRequest: boolean; pendingAccept: boolean; onAccept: () => void; onDecline: () => void; unreadAt?: number }) {
  const store = useStore(); const session = store.session!;
  const [text, setText] = useState(""); const [ttl, setTtl] = useState(0); const [secret, setSecret] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [reactFor, setReactFor] = useState<string | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recStart, setRecStart] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [chatQ, setChatQ] = useState("");
  const [matchIdx, setMatchIdx] = useState(0);
  const [sheetFor, setSheetFor] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [viewer, setViewer] = useState<string | null>(null);
  const touchStart = useRef<{ x: number; y: number; el: HTMLElement | null }>({ x: 0, y: 0, el: null });
  const [atBottom, setAtBottom] = useState(true);
  const recRef = useRef<VoiceRecorder | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const msgsRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const anyFileRef = useRef<HTMLInputElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const lastTyped = useRef(0);
  const lpTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [, tick] = useState(0);
  const touch = isTouchDevice();
  const kbInset = useViewportInset();

  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(t); }, []);
  // Load this chat's saved draft when switching conversations.
  useEffect(() => { setText(store.drafts.get(conv.id) ?? ""); setEditing(null); setReplyTo(null); /* eslint-disable-next-line */ }, [conv.id]);

  function onMsgScroll() {
    const el = msgsRef.current; if (!el) return;
    setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
  }
  function jumpToBottom() { endRef.current?.scrollIntoView({ behavior: "smooth" }); }

  const isGroup = conv.kind === "group";
  const title = isGroup ? conv.group.name : "@" + conv.peer;
  const peer = isGroup ? "" : (conv as any).peer as string;
  const peerKey = isGroup ? "" : (conv as any).peerKey as string;
  const avatarSeed = isGroup ? "group:" + conv.id : peerKey;
  const pp = isGroup ? null : store.profiles.get(peer);
  const recipients = isGroup ? conv.group.members.filter(m => m !== session.username) : [peer];
  const typingSet = store.typing.get(conv.id) ?? new Set<string>();

  const now = Date.now();
  const all = (store.messages.get(conv.id) ?? []).filter(m => !m.expiresAt || m.expiresAt > now);
  const byId = useMemo(() => { const m = new Map<string, ChatMessage>(); for (const x of all) m.set(x.id, x); return m; }, [all]);
  const firstUnreadIdx = unreadAt > 0 ? Math.max(0, all.length - unreadAt) : -1;
  const pinnedIds = store.pinned.get(conv.id) ?? [];
  const pinnedMsgs = pinnedIds.map(id => byId.get(id)).filter(Boolean) as ChatMessage[];
  const matches = chatQ.trim() ? all.filter(m => m.kind === "text" && m.text.toLowerCase().includes(chatQ.trim().toLowerCase())) : [];
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [all.length, typingSet.size]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "auto" }); }, [kbInset]);
  // Tell the sender we have seen their latest message (DM read receipts).
  useEffect(() => {
    if (isRequest || isGroup) return;
    for (let i = all.length - 1; i >= 0; i--) { if (!all[i].mine) { ws.sendRead(peer, all[i].id); break; } }
    // eslint-disable-next-line
  }, [all.length, conv.id]);
  useEffect(() => { if (matches.length) { const i = Math.min(matchIdx, matches.length - 1); scrollToMsg(matches[i].id); } /* eslint-disable-next-line */ }, [chatQ, matchIdx]);
  useEffect(() => { if (reactFor) { const h = () => setReactFor(null); window.addEventListener("click", h); return () => window.removeEventListener("click", h); } }, [reactFor]);

  function emitTyping() {
    const t = Date.now();
    if (t - lastTyped.current > 1500) { lastTyped.current = t; for (const r of recipients) ws.sendTyping(r, isGroup ? conv.id : undefined); }
  }

  function pushLocal(m: Omit<ChatMessage, "to" | "from" | "mine">) {
    const list = store.messages.get(conv.id) ?? [];
    list.push({ ...m, from: session.username, to: conv.id, mine: true });
    store.messages.set(conv.id, list); onChange();
  }

  function beginEdit(m: ChatMessage) {
    setEditing(m); setText(m.text); setReplyTo(null); setSheetFor(null);
    requestAnimationFrame(() => taRef.current?.focus());
  }
  function deleteMsg(m: ChatMessage) {
    setSheetFor(null);
    const list = store.messages.get(conv.id) ?? [];
    const i = list.findIndex(x => x.id === m.id); if (i >= 0) list.splice(i, 1);
    store.messages.set(conv.id, list);
    if (!m.secret) for (const r of recipients) {
      const id = recipients.length > 1 ? `${m.id}#${r}` : m.id;
      ws.sendUnsend(r, id, isGroup ? conv.id.slice(2) : undefined);
    }
    onChange();
  }

  function sendText() {
    if (editing) {
      const body = text.trim();
      if (!body) { setEditing(null); setText(""); return; }
      editing.text = body; editing.editedAt = Date.now();
      for (const r of recipients) {
        const key = store.partnerKeys.get(r); if (!key) continue;
        const enc = encryptMessage(body, key, session.privateKey);
        const id = recipients.length > 1 ? `${editing.id}#${r}` : editing.id;
        ws.sendEdit(r, id, enc.ciphertext, enc.nonce, isGroup ? conv.id.slice(2) : undefined);
      }
      setEditing(null); setText(""); onChange(); return;
    }
    const body = text.trim(); if (!body) return;
    const effTtl = secret ? (ttl || 30) : ttl;
    const id = crypto.randomUUID();
    const replyToId = replyTo?.id;
    for (const r of recipients) {
      const key = store.partnerKeys.get(r); if (!key) continue;
      const enc = encryptMessage(body, key, session.privateKey);
      const payload = {
        to: r, ciphertext: enc.ciphertext, nonce: enc.nonce, ttl: effTtl,
        id: recipients.length > 1 ? `${id}#${r}` : id, replyToId,
        groupId: isGroup ? conv.id.slice(2) : undefined, groupName: isGroup ? conv.group.name : undefined
      };
      if (secret) ws.sendSecret(payload); else ws.send(payload);
    }
    pushLocal({ id, text: body, kind: "text", replyToId, secret, expiresAt: effTtl > 0 ? now + effTtl * 1000 : null, createdAt: now, status: secret ? undefined : "sent" });
    setText(""); setReplyTo(null); setEmojiOpen(false); store.drafts.delete(conv.id);
  }

  async function sendImage(file: File) {
    let img; try { img = await fileToEncodedImage(file); } catch (e: any) { alert(e.message); return; }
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
    pushLocal({ id, text: "", kind: "image", imageUrl: bytesToObjectUrl(img.bytes, img.mime), bytes: img.bytes, mime: img.mime, secret, expiresAt: effTtl > 0 ? now + effTtl * 1000 : null, createdAt: now, status: secret ? undefined : "sent" });
  }

  // Video and arbitrary files (images keep their downscaling path in sendImage).
  async function sendAttachment(file: File) {
    let att; try { att = await readAttachment(file); } catch (e: any) { alert(e.message); return; }
    if (att.kind === "image") { await sendImage(file); return; }
    const raw = att.kind === "file" ? packNamed(att.name, att.bytes) : att.bytes;
    const sealed = sealBlob(raw);
    const effTtl = secret ? (ttl || 30) : ttl;
    const id = crypto.randomUUID();
    for (const r of recipients) {
      const key = store.partnerKeys.get(r); if (!key) continue;
      const wrapped = wrapKeyFor(sealed.key, key, session.privateKey);
      const payload = {
        to: r, kind: att.kind, ciphertext: sealed.ciphertext, nonce: sealed.nonce,
        keyCipher: wrapped.keyCipher, keyNonce: wrapped.keyNonce, mime: att.mime, ttl: effTtl,
        id: recipients.length > 1 ? `${id}#${r}` : id,
        groupId: isGroup ? conv.id.slice(2) : undefined, groupName: isGroup ? conv.group.name : undefined
      };
      if (secret) ws.sendSecret(payload); else ws.send(payload);
    }
    pushLocal({
      id, text: "", kind: att.kind, imageUrl: bytesToObjectUrl(att.bytes, att.mime), bytes: att.bytes, mime: att.mime,
      fileName: att.kind === "file" ? att.name : undefined, fileSize: att.kind === "file" ? att.size : undefined,
      secret, expiresAt: effTtl > 0 ? now + effTtl * 1000 : null, createdAt: now, status: secret ? undefined : "sent"
    });
  }

  async function startRec() {
    const r = new VoiceRecorder(); recRef.current = r;
    try { await r.start(); setRecording(true); setRecStart(Date.now()); }
    catch { alert("Microphone access denied."); recRef.current = null; }
  }
  function cancelRec() { recRef.current?.cancel(); recRef.current = null; setRecording(false); }
  async function finishRec() {
    const r = recRef.current; if (!r) return;
    setRecording(false);
    const v = await r.stop(); recRef.current = null;
    if (v.duration < 0.6) return; // ignore accidental taps
    const sealed = sealBlob(v.bytes);
    const effTtl = secret ? (ttl || 30) : ttl;
    const id = crypto.randomUUID();
    for (const rcp of recipients) {
      const key = store.partnerKeys.get(rcp); if (!key) continue;
      const wrapped = wrapKeyFor(sealed.key, key, session.privateKey);
      const payload = {
        to: rcp, kind: "voice" as const, ciphertext: sealed.ciphertext, nonce: sealed.nonce,
        keyCipher: wrapped.keyCipher, keyNonce: wrapped.keyNonce, mime: v.mime, duration: Math.round(v.duration), ttl: effTtl,
        id: recipients.length > 1 ? `${id}#${rcp}` : id,
        groupId: isGroup ? conv.id.slice(2) : undefined, groupName: isGroup ? conv.group.name : undefined
      };
      if (secret) ws.sendSecret(payload); else ws.send(payload);
    }
    pushLocal({ id, text: "", kind: "voice", imageUrl: bytesToObjectUrl(v.bytes, v.mime), bytes: v.bytes, mime: v.mime, duration: Math.round(v.duration), secret, expiresAt: effTtl > 0 ? now + effTtl * 1000 : null, createdAt: now, status: secret ? undefined : "sent" });
  }

  function toggleReaction(msg: ChatMessage, emoji: string) {
    setReactFor(null);
    const list = store.reactions.get(msg.id) ?? [];
    const idx = list.findIndex(r => r.from === session.username && r.emoji === emoji);
    const remove = idx >= 0;
    if (remove) list.splice(idx, 1); else list.push({ emoji, from: session.username });
    store.reactions.set(msg.id, list);
    for (const r of recipients) ws.sendReaction(r, msg.id, emoji, remove, isGroup ? conv.id.slice(2) : undefined);
    onChange();
  }

  function togglePin(msg: ChatMessage) {
    setReactFor(null);
    const list = store.pinned.get(conv.id) ?? [];
    const i = list.indexOf(msg.id);
    const unpin = i >= 0;
    if (unpin) list.splice(i, 1); else list.push(msg.id);
    store.pinned.set(conv.id, list);
    for (const r of recipients) ws.sendPin(r, msg.id, unpin, isGroup ? conv.id.slice(2) : undefined);
    onChange();
  }

  function scrollToMsg(id: string) {
    const el = document.getElementById("msg-" + id);
    if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1200); }
  }

  function insertEmoji(e: string) {
    const ta = taRef.current;
    if (!ta) { setText(t => t + e); return; }
    const s = ta.selectionStart ?? text.length, en = ta.selectionEnd ?? text.length;
    setText(text.slice(0, s) + e + text.slice(en));
    requestAnimationFrame(() => { ta.focus(); ta.selectionStart = ta.selectionEnd = s + e.length; });
  }

  function quotePreview(m: ChatMessage | undefined): { who: string; body: string } | null {
    if (!m) return null;
    const body = m.kind === "image" ? "Photo" : m.kind === "voice" ? "Voice message"
      : m.kind === "video" ? "Video" : m.kind === "file" ? (m.fileName ?? "File") : m.text;
    return { who: m.mine ? "You" : "@" + m.from, body };
  }

  // Combined touch gesture: long-press opens the action sheet, a short swipe-right
  // starts a reply. Horizontal movement cancels the long-press timer.
  function touchHandlers(m: ChatMessage) {
    if (!touch) return {};
    const clear = () => { if (lpTimer.current) { clearTimeout(lpTimer.current); lpTimer.current = null; } };
    return {
      onTouchStart: (e: React.TouchEvent) => {
        const t = e.touches[0];
        touchStart.current = { x: t.clientX, y: t.clientY, el: e.currentTarget as HTMLElement };
        clear(); lpTimer.current = setTimeout(() => setSheetFor(m), 450);
      },
      onTouchMove: (e: React.TouchEvent) => {
        const t = e.touches[0]; const s = touchStart.current;
        const dx = t.clientX - s.x, dy = t.clientY - s.y;
        if (Math.abs(dx) > 8 || Math.abs(dy) > 8) clear();
        if (s.el && dx > 0 && Math.abs(dx) > Math.abs(dy)) s.el.style.transform = `translateX(${Math.min(dx, 70)}px)`;
      },
      onTouchEnd: (e: React.TouchEvent) => {
        clear();
        const t = e.changedTouches[0]; const s = touchStart.current;
        const dx = t.clientX - s.x, dy = t.clientY - s.y;
        if (s.el) { s.el.style.transition = "transform 0.18s var(--ease)"; s.el.style.transform = ""; setTimeout(() => { if (s.el) s.el.style.transition = ""; }, 200); }
        if (dx > 60 && Math.abs(dx) > Math.abs(dy)) { setReplyTo(m); taRef.current?.focus(); }
      }
    };
  }

  function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    for (const f of files) sendAttachment(f);
    e.target.value = "";
  }
  const typingNames = [...typingSet];

  return (
    <div className={`chat ${secret ? "secret-mode" : ""}`} style={{ paddingBottom: kbInset || undefined }}>
      <header className="chat-head">
        <div className="chat-who">
          <button className="back-btn" onClick={onBack} aria-label="Back"><IconBack size={20} /></button>
          {isGroup
            ? <span className="group-ava"><IconUsers size={18} /></span>
            : <Avatar seed={avatarSeed} style={pp?.style} accent={pp?.accent} label={peer} photoUrl={store.avatarPhotos.get(peer)} size={36} online={store.online.has(peer)} />}
          <div>
            <div className="chat-name">{title}</div>
            <div className="chat-status">
              {typingNames.length
                ? <span className="typing-text">{isGroup ? `${typingNames[0]} is typing…` : "typing…"}</span>
                : isGroup ? `${conv.group.members.length} members`
                : store.online.has(peer) ? "online" : "offline"}
            </div>
          </div>
        </div>
        <div className="chat-actions">
          <button className="icon-btn" onClick={() => { setSearchOpen(o => !o); setChatQ(""); }} title="Search in chat" aria-label="Search"><IconSearch size={17} /></button>
          {!isGroup && <button className="icon-btn" onClick={() => onCall(peer)} title="Audio call" aria-label="Call"><IconPhone size={17} /></button>}
          {!isGroup && <button className="ghost-btn" onClick={onVerify} title="Verify safety number"><IconShield size={16} /> <span className="btn-label">Verify</span></button>}
          {!isGroup && (
            <button className={`ghost-btn ${secret ? "on" : ""}`} onClick={() => setSecret(s => !s)} title="Secret chat">
              {secret ? <IconLock size={16} /> : <IconLockOpen size={16} />} <span className="btn-label">{secret ? "Secret" : "Secret off"}</span>
            </button>
          )}
        </div>
      </header>

      {searchOpen && (
        <div className="chat-search">
          <IconSearch size={15} />
          <input autoFocus placeholder="Search in this chat" value={chatQ}
                 onChange={e => { setChatQ(e.target.value); setMatchIdx(0); }}
                 onKeyDown={e => { if (e.key === "Escape") { setSearchOpen(false); setChatQ(""); } }} />
          <span className="match-count">{matches.length ? `${Math.min(matchIdx + 1, matches.length)}/${matches.length}` : chatQ ? "0" : ""}</span>
          <button className="icon-btn sm" disabled={!matches.length} onClick={() => setMatchIdx(i => (i - 1 + matches.length) % matches.length)} aria-label="Previous"><IconChevUp size={16} /></button>
          <button className="icon-btn sm" disabled={!matches.length} onClick={() => setMatchIdx(i => (i + 1) % matches.length)} aria-label="Next"><IconChevDown size={16} /></button>
          <button className="icon-btn sm" onClick={() => { setSearchOpen(false); setChatQ(""); }} aria-label="Close"><IconClose size={16} /></button>
        </div>
      )}

      {pinnedMsgs.length > 0 && (
        <div className="pin-bar" onClick={() => scrollToMsg(pinnedMsgs[pinnedMsgs.length - 1].id)}>
          <IconPin size={14} />
          <div className="pin-body">
            <b>Pinned{pinnedMsgs.length > 1 ? ` · ${pinnedMsgs.length}` : ""}</b>
            <span>{(() => { const p = pinnedMsgs[pinnedMsgs.length - 1]; return quotePreview(p)?.body; })()}</span>
          </div>
          <button className="icon-btn sm" onClick={e => { e.stopPropagation(); togglePin(pinnedMsgs[pinnedMsgs.length - 1]); }} aria-label="Unpin"><IconClose size={15} /></button>
        </div>
      )}

      {secret && (
        <div className="secret-banner">
          <IconLock size={15} /> Secret chat: messages relay only while you are both online, are never stored,
          and erase themselves. Screenshots are not protected.
        </div>
      )}

      <div className="messages" ref={msgsRef} onScroll={onMsgScroll}>
        {all.length === 0 && (
          <div className="thread-empty">
            {isGroup ? <span className="group-ava lg"><IconUsers size={26} /></span> : <Avatar seed={avatarSeed} style={pp?.style} accent={pp?.accent} label={peer} photoUrl={store.avatarPhotos.get(peer)} size={56} />}
            <p>{isGroup ? `${conv.group.name} - ${conv.group.members.length} members` : `This is the start of your conversation with @${peer}.`}</p>
            <span>Everything you send is encrypted to {isGroup ? "each member" : "their"} key{isGroup ? "s" : " alone"}.</span>
          </div>
        )}
        {all.map((m, i) => {
          const prev = all[i - 1];
          const grouped = prev && prev.mine === m.mine && prev.from === m.from && m.createdAt - prev.createdAt < 60_000;
          const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
          const showSender = isGroup && !m.mine && (!grouped || newDay);
          const quote = quotePreview(m.replyToId ? byId.get(m.replyToId) : undefined);
          const reactions = store.reactions.get(m.id) ?? [];
          const grouptByEmoji = reactions.reduce((acc, r) => {
            const e = acc.get(r.emoji) ?? { count: 0, mine: false };
            e.count++; if (r.from === session.username) e.mine = true; acc.set(r.emoji, e); return acc;
          }, new Map<string, { count: number; mine: boolean }>());
          const spp = isGroup ? store.profiles.get(m.from) : pp;
          return (
            <div key={m.id}>
              {i === firstUnreadIdx && <div className="new-sep"><span>New messages</span></div>}
              {newDay && <div className="day-sep"><span>{dayLabel(m.createdAt)}</span></div>}
              <div id={`msg-${m.id}`} className={`row ${m.mine ? "mine" : "theirs"} ${grouped && !newDay ? "grouped" : ""}`}>
                {isGroup && !m.mine && (
                  <span className="row-ava">{(!grouped || newDay) ? <Avatar seed={store.partnerKeys.get(m.from) ?? m.from} style={spp?.style} accent={spp?.accent} label={m.from} photoUrl={store.avatarPhotos.get(m.from)} size={28} /> : null}</span>
                )}
                <div className="bubble-wrap" {...touchHandlers(m)}>
                  <div className={`bubble ${m.secret ? "secret" : ""} ${m.kind === "image" ? "has-image" : ""} ${m.kind === "voice" ? "has-voice" : ""}`}>
                    {showSender && <span className="bubble-sender">@{m.from}</span>}
                    {quote && <span className="quote"><b>{quote.who}</b>{quote.body}</span>}
                    {m.kind === "image" && m.imageUrl && <img className="bubble-img" src={m.imageUrl} alt="" loading="lazy" onClick={() => setViewer(m.imageUrl!)} />}
                    {m.kind === "video" && m.imageUrl && <video className="bubble-video" src={m.imageUrl} controls preload="metadata" />}
                    {m.kind === "file" && m.imageUrl && (
                      <a className="file-chip" href={m.imageUrl} download={m.fileName ?? "file"}>
                        <span className="file-ico"><IconFile size={18} /></span>
                        <span className="file-meta"><b>{m.fileName ?? "file"}</b><span>{m.fileSize != null ? formatBytes(m.fileSize) : ""}</span></span>
                        <IconDownload size={17} className="file-dl" />
                      </a>
                    )}
                    {m.kind === "voice" && m.imageUrl && <VoiceBubble src={m.imageUrl} duration={m.duration} seed={m.id} />}
                    {m.text && <span className="bubble-text">{chatQ.trim() ? highlight(m.text, chatQ.trim()) : m.text}</span>}
                    <span className="bubble-meta">
                      {m.expiresAt && <span className="countdown"><IconTimer size={12} /> {secondsLeft(m.expiresAt, now)}s</span>}
                      {m.editedAt && <span className="bubble-edited">edited</span>}
                      <span className="bubble-time">{clockTime(m.createdAt)}</span>
                      {m.mine && m.status && (
                        m.status === "read" ? <IconChecks size={14} className="tick read" />
                        : m.status === "delivered" ? <IconChecks size={14} className="tick done" />
                        : <IconCheck size={14} className="tick" />)}
                    </span>
                  </div>
                  <div className="msg-tools">
                    <button title="React" onClick={e => { e.stopPropagation(); setReactFor(reactFor === m.id ? null : m.id); }}><IconSmile size={15} /></button>
                    <button title="Reply" onClick={() => { setReplyTo(m); taRef.current?.focus(); }}><IconReply size={15} /></button>
                    {m.kind === "text" && <button title="Copy" onClick={() => navigator.clipboard?.writeText(m.text)}><IconCopy size={15} /></button>}
                    <button title={pinnedIds.includes(m.id) ? "Unpin" : "Pin"} className={pinnedIds.includes(m.id) ? "on" : ""} onClick={() => togglePin(m)}><IconPin size={15} /></button>
                    {m.mine && m.kind === "text" && <button title="Edit" onClick={() => beginEdit(m)}><IconPencil size={15} /></button>}
                    {m.mine && <button title="Delete" onClick={() => deleteMsg(m)}><IconTrash size={15} /></button>}
                  </div>
                  {reactFor === m.id && (
                    <div className="react-bar" onClick={e => e.stopPropagation()}>
                      {QUICK.map(e => <button key={e} onClick={() => toggleReaction(m, e)}>{e}</button>)}
                    </div>
                  )}
                  {grouptByEmoji.size > 0 && (
                    <div className={`reactions ${m.mine ? "mine" : ""}`}>
                      {[...grouptByEmoji].map(([e, info]) => (
                        <button key={e} className={`reaction ${info.mine ? "mine" : ""}`} onClick={() => toggleReaction(m, e)}>
                          {e} {info.count > 1 && <span>{info.count}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        {typingNames.length > 0 && (
          <div className="row theirs"><div className="bubble typing-bubble"><span /><span /><span /></div></div>
        )}
        {sheetFor && (
          <div className="sheet-backdrop" onClick={() => setSheetFor(null)}>
            <div className="action-sheet" onClick={e => e.stopPropagation()}>
              <div className="sheet-reactions">
                {QUICK.map(e => <button key={e} onClick={() => { toggleReaction(sheetFor, e); setSheetFor(null); }}>{e}</button>)}
              </div>
              <button className="sheet-row" onClick={() => { setReplyTo(sheetFor); setSheetFor(null); taRef.current?.focus(); }}><IconReply size={18} /> Reply</button>
              {sheetFor.kind === "text" && <button className="sheet-row" onClick={() => { navigator.clipboard?.writeText(sheetFor.text); setSheetFor(null); }}><IconCopy size={18} /> Copy</button>}
              <button className="sheet-row" onClick={() => { togglePin(sheetFor); setSheetFor(null); }}><IconPin size={18} /> {pinnedIds.includes(sheetFor.id) ? "Unpin" : "Pin"}</button>
              {sheetFor.mine && sheetFor.kind === "text" && <button className="sheet-row" onClick={() => beginEdit(sheetFor)}><IconPencil size={18} /> Edit</button>}
              {sheetFor.mine && <button className="sheet-row danger" onClick={() => deleteMsg(sheetFor)}><IconTrash size={18} /> Delete</button>}
              <button className="sheet-row cancel" onClick={() => setSheetFor(null)}>Cancel</button>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {!atBottom && (
        <button className="jump-bottom" onClick={jumpToBottom} aria-label="Scroll to latest"><IconChevDown size={20} /></button>
      )}

      {viewer && (
        <div className="photo-viewer" onClick={() => setViewer(null)}>
          <button className="icon-btn viewer-close" aria-label="Close"><IconClose size={22} /></button>
          <img src={viewer} alt="" onClick={e => e.stopPropagation()} />
        </div>
      )}

      {editing && (
        <div className="reply-chip">
          <IconPencil size={15} />
          <div className="reply-chip-body">
            <b>Editing</b>
            <span>{editing.text}</span>
          </div>
          <button className="icon-btn" onClick={() => { setEditing(null); setText(""); }} aria-label="Cancel edit"><IconClose size={16} /></button>
        </div>
      )}
      {replyTo && !editing && (
        <div className="reply-chip">
          <IconReply size={15} />
          <div className="reply-chip-body">
            <b>{replyTo.mine ? "You" : "@" + replyTo.from}</b>
            <span>{quotePreview(replyTo)?.body}</span>
          </div>
          <button className="icon-btn" onClick={() => setReplyTo(null)} aria-label="Cancel reply"><IconClose size={16} /></button>
        </div>
      )}

      {pendingAccept && !isRequest && (
        <div className="pending-banner"><IconTimer size={14} /> Request sent. Waiting for {title} to accept it.</div>
      )}
      {isRequest ? (
        <footer className="request-bar">
          <span className="request-bar-text">{title} wants to message you.</span>
          <div className="request-bar-actions">
            <button className="ghost-btn" onClick={onDecline}><IconTrash size={16} /> Delete</button>
            <button className="primary sm" onClick={onAccept}>Accept</button>
          </div>
        </footer>
      ) : (
      <footer className="composer">
        {recording ? (
          <div className="recording">
            <button className="compose-icon danger" title="Cancel" onClick={cancelRec}><IconTrash size={18} /></button>
            <span className="rec-dot" />
            <span className="rec-time">{formatDuration((now - recStart) / 1000)}</span>
            <span className="rec-hint">Recording… release to send</span>
            <button className="send-btn" onClick={finishRec} aria-label="Send voice"><IconSend size={18} /></button>
          </div>
        ) : (
          <>
            <input ref={fileRef} type="file" accept="image/*,video/*" multiple hidden onChange={onPickFile} />
            <input ref={anyFileRef} type="file" multiple hidden onChange={onPickFile} />
            <button className="compose-icon" title="Photo or video" onClick={() => fileRef.current?.click()}><IconImage size={18} /></button>
            <button className="compose-icon" title="Attach file" onClick={() => anyFileRef.current?.click()}><IconPaperclip size={18} /></button>
            <div className="emoji-wrap">
              <button className={`compose-icon ${emojiOpen ? "on" : ""}`} title="Emoji" onClick={() => setEmojiOpen(o => !o)}><IconSmile size={18} /></button>
              {emojiOpen && (
                <div className="emoji-picker" onMouseLeave={() => setEmojiOpen(false)}>
                  {PICKER.map(e => <button key={e} onClick={() => insertEmoji(e)}>{e}</button>)}
                </div>
              )}
            </div>
            <label className="ttl-select" title="Disappearing timer">
              <IconTimer size={16} />
              <select value={ttl} onChange={e => setTtl(Number(e.target.value))}>
                {TTLS.map(t => <option key={t.v} value={t.v}>{t.label}</option>)}
              </select>
            </label>
            <textarea
              ref={taRef} className="compose-input" rows={1} value={text} placeholder={secret ? "Secret message" : `Message ${title}`}
              onChange={e => { setText(e.target.value); if (!editing) store.drafts.set(conv.id, e.target.value); emitTyping(); }}
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendText(); } }}
            />
            {text.trim()
              ? <button className="send-btn" onClick={sendText} aria-label="Send"><IconSend size={18} /></button>
              : <button className="send-btn mic" onClick={startRec} aria-label="Record voice"><IconMic size={18} /></button>}
          </>
        )}
      </footer>
      )}
    </div>
  );
}
