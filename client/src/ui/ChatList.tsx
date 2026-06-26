import { useEffect, useRef, useState } from "react";
import { useStore, lastActivity, type Conv, type Group } from "../store.js";
import { WsClient, fetchPublicKey } from "../api.js";
import { decryptMessage, unwrapKey, unsealBlob, sealBlob, wrapKeyFor } from "../crypto.js";
import { bytesToObjectUrl } from "../lib/image.js";
import { unpackNamed } from "../lib/file.js";
import { getOwnPhoto } from "../lib/ownphoto.js";
import { relativeTime } from "../lib/time.js";
import { groupConvId, isGroupConv, groupIdOf } from "../lib/conversation.js";
import { loadThemeId } from "../lib/theme.js";
import { searchConversations, searchMessages, convDisplayName } from "../lib/search.js";
import { showMessageNotification, chime, requestNotifyPermission, notifyEnabled } from "../lib/notify.js";
import { registerPush } from "../lib/push.js";
import { CallManager } from "../lib/call.js";
import { ChatView } from "./ChatView.js";
import { VerifyModal } from "./VerifyModal.js";
import { SettingsModal } from "./SettingsModal.js";
import { NewGroupModal } from "./NewGroupModal.js";
import { CallOverlay } from "./CallOverlay.js";
import { Avatar } from "./Avatar.js";
import { IconSettings, IconPlus, IconUsers, IconSearch } from "./icons.js";
import type { WsFrame } from "../../../shared/types.js";

export function ChatList() {
  const store = useStore();
  const session = store.session!;
  const [peer, setPeer] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const [unreadAt, setUnreadAt] = useState(0);
  const [verifyPeer, setVerifyPeer] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [themeId, setThemeId] = useState(loadThemeId());
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [ownPhotoUrl, setOwnPhotoUrl] = useState<string | undefined>(() => {
    const o = getOwnPhoto(); return o ? bytesToObjectUrl(o.bytes, o.mime) : undefined;
  });
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [, force] = useState(0);
  const wsRef = useRef<WsClient | null>(null);
  const callRef = useRef<CallManager | null>(null);
  const typingTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const activeRef = useRef<string | null>(null);
  activeRef.current = active;

  function bump() { store.requestPersist(); force(n => n + 1); }

  async function ensureKey(handle: string): Promise<string | null> {
    if (store.partnerKeys.has(handle)) return store.partnerKeys.get(handle)!;
    try {
      const r = await fetchPublicKey(handle);
      store.partnerKeys.set(handle, r.publicKey);
      store.profiles.set(handle, { style: r.genStyle, accent: r.genAccent });
      // newly-known contact: pull their photo and push ours
      wsRef.current?.sendProfileRequest(handle);
      sendMyPhotoTo(handle);
      return r.publicKey;
    } catch { return null; }
  }

  function sendMyPhotoTo(handle: string) {
    const own = getOwnPhoto(); const key = store.partnerKeys.get(handle);
    if (!own || !key || !wsRef.current) return;
    const sealed = sealBlob(own.bytes);
    const wrapped = wrapKeyFor(sealed.key, key, session.privateKey);
    wsRef.current.sendProfilePhoto({ to: handle, ciphertext: sealed.ciphertext, nonce: sealed.nonce, keyCipher: wrapped.keyCipher, keyNonce: wrapped.keyNonce, mime: own.mime });
  }

  function broadcastPhoto() {
    const o = getOwnPhoto();
    setOwnPhotoUrl(o ? bytesToObjectUrl(o.bytes, o.mime) : undefined);
    for (const h of store.partnerKeys.keys()) sendMyPhotoTo(h);
    bump();
  }

  const pcfg = (h: string) => ({ style: store.profiles.get(h)?.style, accent: store.profiles.get(h)?.accent, label: h, photoUrl: store.avatarPhotos.get(h) });
  const mecfg = { style: session.genStyle, accent: session.genAccent, label: session.username, photoUrl: ownPhotoUrl };

  useEffect(() => {
    if (notifyEnabled()) requestNotifyPermission().then(ok => { if (ok) registerPush(session.jwt); });
  }, []);

  useEffect(() => {
    const ws = new WsClient(session.jwt);
    wsRef.current = ws;
    callRef.current = new CallManager(session.jwt, s => ws.sendCallSignal(s as any), bump, stream => setRemoteStream(stream));
    ws.onFrame(async (f: WsFrame) => {
      if (f.t === "call-offer" && f.from) { await ensureKey(f.from); callRef.current?.incoming(f.from, f.sdp); bump(); return; }
      if (f.t === "call-answer") { callRef.current?.onAnswer(f.sdp); return; }
      if (f.t === "call-ice") { callRef.current?.onIce(f.candidate); return; }
      if (f.t === "call-end") { callRef.current?.remoteEnded(); setRemoteStream(null); bump(); return; }
      if (f.t === "presence") {
        if (f.online) store.online.add(f.username); else store.online.delete(f.username);
        bump();
      }
      if (f.t === "ack") {
        for (const list of store.messages.values()) {
          const m = list.find(x => x.id === f.id || f.id.startsWith(x.id + "#"));
          if (m && m.status === "sent") { m.status = "delivered"; bump(); break; }
        }
      }
      if (f.t === "group-invite") {
        store.groups.set(f.groupId, { id: f.groupId, name: f.name, members: f.members });
        const cid = groupConvId(f.groupId);
        store.accepted.add(cid);
        if (!store.messages.has(cid)) store.messages.set(cid, []);
        for (const m of f.members) if (m !== session.username) ensureKey(m);
        bump();
      }
      if (f.t === "profile-request" && f.from) {
        sendMyPhotoTo(f.from);
      }
      if (f.t === "profile-photo" && f.from) {
        const senderKey = await ensureKey(f.from);
        if (senderKey) {
          try {
            const key = unwrapKey(f.keyCipher, f.keyNonce, senderKey, session.privateKey);
            const bytes = unsealBlob(f.ciphertext, f.nonce, key);
            store.avatarPhotos.set(f.from, bytesToObjectUrl(bytes, f.mime)); bump();
          } catch { /* ignore bad photo */ }
        }
      }
      if (f.t === "request-accept" && f.from) {
        store.pendingOut.delete(f.from); store.accepted.add(f.from); bump();
      }
      if (f.t === "read" && f.from) {
        const cid = f.groupId ? groupConvId(f.groupId) : f.from;
        const list = store.messages.get(cid);
        const target = list?.find(x => x.id === f.msgId || f.msgId.startsWith(x.id + "#"));
        if (list && target) {
          // mark every message I sent up to the one they read as "read"
          for (const m of list) if (m.mine && m.status && m.createdAt <= target.createdAt) m.status = "read";
          bump();
        }
      }
      if (f.t === "edit" && f.from) {
        const cid = f.groupId ? groupConvId(f.groupId) : f.from;
        const list = store.messages.get(cid);
        const m = list?.find(x => x.id === f.msgId || f.msgId.startsWith(x.id + "#"));
        if (m && m.kind === "text") {
          try { m.text = decryptMessage(f.ciphertext, f.nonce, store.partnerKeys.get(f.from)!, session.privateKey); m.editedAt = Date.now(); bump(); }
          catch { /* ignore bad edit */ }
        }
      }
      if (f.t === "unsend" && f.from) {
        const cid = f.groupId ? groupConvId(f.groupId) : f.from;
        const list = store.messages.get(cid);
        if (list) {
          const i = list.findIndex(x => x.id === f.msgId || f.msgId.startsWith(x.id + "#"));
          if (i >= 0) { list.splice(i, 1); store.messages.set(cid, list); bump(); }
        }
      }
      if (f.t === "pin") {
        const cid = f.groupId ? groupConvId(f.groupId) : f.from!;
        const list = store.pinned.get(cid) ?? [];
        const i = list.indexOf(f.msgId);
        if (f.unpin) { if (i >= 0) list.splice(i, 1); }
        else if (i < 0) list.push(f.msgId);
        store.pinned.set(cid, list); bump();
      }
      if (f.t === "reaction" && f.from) {
        const list = store.reactions.get(f.msgId) ?? [];
        const idx = list.findIndex(r => r.from === f.from && r.emoji === f.emoji);
        if (f.remove) { if (idx >= 0) list.splice(idx, 1); }
        else if (idx < 0) list.push({ emoji: f.emoji, from: f.from });
        store.reactions.set(f.msgId, list); bump();
      }
      if (f.t === "typing" && f.from) {
        const cid = f.groupId ? groupConvId(f.groupId) : f.from;
        const set = store.typing.get(cid) ?? new Set<string>();
        set.add(f.from); store.typing.set(cid, set);
        const tk = `${cid}:${f.from}`;
        const prev = typingTimers.current.get(tk);
        if (prev) clearTimeout(prev);
        typingTimers.current.set(tk, setTimeout(() => {
          store.typing.get(cid)?.delete(f.from!); bump();
        }, 3500));
        bump();
      }
      if (f.t === "message" || f.t === "secret") {
        const from = f.from!;
        const senderKey = await ensureKey(from);
        if (!senderKey) return;
        const cid = f.groupId ? groupConvId(f.groupId) : from;
        if (f.groupId && !store.groups.has(f.groupId)) {
          store.groups.set(f.groupId, { id: f.groupId, name: f.groupName ?? "Group", members: [from, session.username] });
        }
        store.typing.get(cid)?.delete(from);

        let kind: "text" | "image" | "voice" | "video" | "file" = "text"; let text = ""; let imageUrl: string | undefined; let mime: string | undefined;
        let mediaBytes: Uint8Array | undefined; let fileName: string | undefined; let fileSize: number | undefined;
        try {
          if ((f.kind === "image" || f.kind === "voice" || f.kind === "video" || f.kind === "file") && f.keyCipher && f.keyNonce && f.mime) {
            const key = unwrapKey(f.keyCipher, f.keyNonce, senderKey, session.privateKey);
            let bytes = unsealBlob(f.ciphertext, f.nonce, key);
            if (f.kind === "file") { const u = unpackNamed(bytes); fileName = u.name; bytes = u.bytes; fileSize = bytes.length; }
            kind = f.kind; mime = f.mime; imageUrl = bytesToObjectUrl(bytes, mime); mediaBytes = bytes;
          } else {
            text = decryptMessage(f.ciphertext, f.nonce, senderKey, session.privateKey);
          }
        } catch { text = "Cannot decrypt this message."; }

        const list = store.messages.get(cid) ?? [];
        list.push({
          id: (f as any).id ?? crypto.randomUUID(), from, to: cid, text, kind, imageUrl, mime, bytes: mediaBytes, fileName, fileSize,
          duration: (f as any).duration, replyToId: (f as any).replyToId,
          mine: false, secret: f.t === "secret",
          expiresAt: f.ttl > 0 ? Date.now() + f.ttl * 1000 : null, createdAt: Date.now()
        });
        store.messages.set(cid, list);
        // A reply on a chat I started means they accepted my request.
        if (store.pendingOut.has(cid)) { store.pendingOut.delete(cid); store.accepted.add(cid); }
        // Group threads are always accepted; only unknown DMs become requests.
        if (f.groupId) store.accepted.add(cid);
        if (activeRef.current !== cid) store.unread.set(cid, (store.unread.get(cid) ?? 0) + 1);
        if (document.hidden) {
          const preview = kind === "image" ? "Photo" : kind === "voice" ? "Voice message"
            : kind === "video" ? "Video" : kind === "file" ? (fileName ?? "File") : text;
          showMessageNotification(from, preview); chime();
        }
        bump();
      }
    });
    ws.connect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openPeer(name: string) {
    const n = name.trim().replace(/^@/, "").toLowerCase();
    if (!n || n === session.username) return;
    if (!(await ensureKey(n))) { setErr(`No one goes by @${n}.`); return; }
    if (!store.messages.has(n)) store.messages.set(n, []);
    // I started this chat: it's mine to see, but pending until they accept.
    if (!store.accepted.has(n)) { store.accepted.add(n); store.pendingOut.add(n); }
    store.unread.delete(n);
    setUnreadAt(0); setActive(n); setPeer(""); setAdding(false); setErr(null);
  }

  function createGroup(name: string, members: string[]) {
    const gid = crypto.randomUUID();
    const all = Array.from(new Set([session.username, ...members]));
    const group: Group = { id: gid, name, members: all };
    store.groups.set(gid, group);
    const cid = groupConvId(gid);
    store.accepted.add(cid);
    store.messages.set(cid, []);
    for (const m of all) if (m !== session.username) wsRef.current?.sendInvite(m, gid, name, all);
    setGroupOpen(false); setActive(cid); bump();
  }

  function select(cid: string) { setUnreadAt(store.unread.get(cid) ?? 0); store.unread.delete(cid); setActive(cid); bump(); }

  function acceptRequest(cid: string) {
    store.accepted.add(cid); store.pendingOut.delete(cid);
    if (!isGroupConv(cid)) wsRef.current?.sendRequestAccept(cid);
    bump();
  }
  function declineRequest(cid: string) {
    store.messages.delete(cid); store.unread.delete(cid);
    store.accepted.delete(cid); store.pendingOut.delete(cid); store.pinned.delete(cid);
    if (activeRef.current === cid) setActive(null);
    bump();
  }

  const allConvs = [...store.messages.keys()].sort(
    (a, b) => lastActivity(store.messages.get(b)!) - lastActivity(store.messages.get(a)!)
  );
  // Incoming DMs from people I have not accepted are message requests.
  const requestConvs = allConvs.filter(cid => !isGroupConv(cid) && !store.accepted.has(cid));
  const convs = allConvs.filter(cid => store.accepted.has(cid));
  const now = Date.now();
  const totalUnread = [...store.unread.values()].reduce((a, b) => a + b, 0);
  useEffect(() => { document.title = totalUnread > 0 ? `(${totalUnread}) Sotto` : "Sotto - speak in confidence"; }, [totalUnread]);

  function buildConv(cid: string): Conv | null {
    if (isGroupConv(cid)) {
      const g = store.groups.get(groupIdOf(cid)); if (!g) return null;
      return { kind: "group", id: cid, group: g };
    }
    const key = store.partnerKeys.get(cid); if (!key) return null;
    return { kind: "dm", id: cid, peer: cid, peerKey: key };
  }
  const activeConv = active ? buildConv(active) : null;

  function lastPreview(cid: string): string {
    const list = store.messages.get(cid)!; const last = list[list.length - 1];
    if (!last) return "No messages yet";
    const body = last.kind === "image" ? "Photo" : last.kind === "voice" ? "Voice message"
      : last.kind === "video" ? "Video" : last.kind === "file" ? (last.fileName ?? "File") : last.text;
    const grp = isGroupConv(cid);
    return (last.mine ? "You: " : grp ? `${last.from}: ` : "") + body;
  }

  const convName = (cid: string) => convDisplayName(cid, isGroupConv(cid) ? store.groups.get(groupIdOf(cid))?.name : undefined);
  const q = query.trim();
  const matchedConvs = q ? searchConversations(new Map(convs.map(cid => [cid, convName(cid)])), q) : [];
  const msgHits = q ? searchMessages(store.messages, q) : [];

  return (
    <div className={`shell ${active ? "show-chat" : "show-list"}`}>
      <aside className="sidebar">
        <header className="side-head">
          <div className="me">
            <Avatar seed={session.publicKey} {...mecfg} size={34} online />
            <span className="me-name">@{session.username}</span>
          </div>
          <button className="icon-btn" title="Settings" onClick={() => setSettingsOpen(true)} aria-label="Settings"><IconSettings /></button>
        </header>

        <div className="search-row">
          <IconSearch size={15} />
          <input placeholder="Search chats and messages" value={query} onChange={e => setQuery(e.target.value)} />
          {q && <button className="icon-btn sm" onClick={() => setQuery("")} aria-label="Clear search"><IconPlus size={15} className="rot45" /></button>}
        </div>

        <div className="side-actions" style={q ? { display: "none" } : undefined}>
          {adding ? (
            <div className="newchat">
              <input autoFocus placeholder="@handle" value={peer}
                     onChange={e => { setPeer(e.target.value); setErr(null); }}
                     onKeyDown={e => { if (e.key === "Enter") openPeer(peer); if (e.key === "Escape") { setAdding(false); setErr(null); } }} />
              <button className="primary sm" onClick={() => openPeer(peer)}>Start</button>
            </div>
          ) : (
            <>
              <button className="newchat-trigger" onClick={() => setAdding(true)}><IconPlus size={16} /> New chat</button>
              <button className="newchat-trigger" onClick={() => setGroupOpen(true)}><IconUsers size={16} /> New group</button>
            </>
          )}
        </div>
        {err && <div className="err side-err">{err}</div>}

        {q && (
          <div className="search-results">
            {matchedConvs.length === 0 && msgHits.length === 0 && (
              <div className="peers-empty"><p>No matches.</p><span>Try another word.</span></div>
            )}
            {matchedConvs.length > 0 && <div className="search-head">Conversations</div>}
            {matchedConvs.map(cid => {
              const grp = isGroupConv(cid);
              return (
                <div key={cid} className="peer-row" onClick={() => { select(cid); setQuery(""); }}>
                  {grp ? <span className="group-ava"><IconUsers size={18} /></span>
                       : <Avatar seed={store.partnerKeys.get(cid) ?? cid} {...pcfg(cid)} size={36} online={store.online.has(cid)} />}
                  <div className="peer-body"><div className="peer-top"><span className="peer-name">{convName(cid)}</span></div>
                    <div className="peer-bottom"><span className="peer-last">{lastPreview(cid)}</span></div></div>
                </div>
              );
            })}
            {msgHits.length > 0 && <div className="search-head">Messages</div>}
            {msgHits.map(({ convId, message }) => {
              const grp = isGroupConv(convId);
              return (
                <div key={message.id} className="peer-row" onClick={() => { select(convId); setQuery(""); }}>
                  {grp ? <span className="group-ava"><IconUsers size={18} /></span>
                       : <Avatar seed={store.partnerKeys.get(convId) ?? convId} {...pcfg(convId)} size={36} />}
                  <div className="peer-body">
                    <div className="peer-top"><span className="peer-name">{convName(convId)}</span>
                      <span className="peer-time">{relativeTime(message.createdAt, now)}</span></div>
                    <div className="peer-bottom"><span className="peer-last">{message.mine ? "You: " : ""}{message.text}</span></div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!q && requestConvs.length > 0 && (
          <div className="requests">
            <div className="search-head">Requests · {requestConvs.length}</div>
            {requestConvs.map(cid => (
              <div key={cid} className="peer-row request-row">
                <div className="req-main" onClick={() => select(cid)}>
                  <Avatar seed={store.partnerKeys.get(cid) ?? cid} {...pcfg(cid)} size={40} online={store.online.has(cid)} />
                  <div className="peer-body">
                    <div className="peer-top"><span className="peer-name">@{cid}</span></div>
                    <div className="peer-bottom"><span className="peer-last">{lastPreview(cid)}</span></div>
                  </div>
                </div>
                <div className="req-actions">
                  <button className="primary sm" onClick={() => acceptRequest(cid)}>Accept</button>
                  <button className="icon-btn sm" title="Delete" onClick={() => declineRequest(cid)}><IconPlus size={15} className="rot45" /></button>
                </div>
              </div>
            ))}
          </div>
        )}

        <ul className="peers" style={q ? { display: "none" } : undefined}>
          {convs.length === 0 && requestConvs.length === 0 && !adding && (
            <li className="peers-empty">
              <p>Quiet here.</p>
              <span>Start a chat or a group to begin.</span>
            </li>
          )}
          {convs.map((cid, i) => {
            const grp = isGroupConv(cid);
            const g = grp ? store.groups.get(groupIdOf(cid)) : null;
            const name = grp ? (g?.name ?? "Group") : "@" + cid;
            const unread = store.unread.get(cid) ?? 0;
            const last = store.messages.get(cid)!.slice(-1)[0];
            const typing = (store.typing.get(cid)?.size ?? 0) > 0;
            return (
              <li key={cid} className={`peer-row ${cid === active ? "active" : ""}`} onClick={() => select(cid)}
                  style={{ ["--i" as any]: i }}>
                {grp
                  ? <span className="group-ava"><IconUsers size={18} /></span>
                  : <Avatar seed={store.partnerKeys.get(cid) ?? cid} {...pcfg(cid)} size={40} online={store.online.has(cid)} />}
                <div className="peer-body">
                  <div className="peer-top"><span className="peer-name">{name}</span>
                    {last && <span className="peer-time">{relativeTime(last.createdAt, now)}</span>}</div>
                  <div className="peer-bottom">
                    <span className="peer-last">
                      {typing ? <em className="typing-text">typing…</em> : lastPreview(cid)}
                    </span>
                    {unread > 0 && <span className="badge">{unread}</span>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <footer className="side-foot">Server stores only ciphertext.</footer>
      </aside>

      <main className="main">
        {activeConv && wsRef.current ? (
          <ChatView conv={activeConv} ws={wsRef.current} onBack={() => setActive(null)}
            onChange={bump} onVerify={() => activeConv.kind === "dm" && setVerifyPeer(activeConv.peer)}
            onCall={p => callRef.current?.start(p)}
            isRequest={activeConv.kind === "dm" && !store.accepted.has(active!)}
            pendingAccept={store.pendingOut.has(active!)}
            onAccept={() => acceptRequest(active!)} onDecline={() => declineRequest(active!)}
            unreadAt={unreadAt} />
        ) : (
          <div className="empty">
            <div className="empty-mark">sotto</div>
            <p>Select a conversation, or start a new one.</p>
          </div>
        )}
      </main>

      {verifyPeer && (
        <VerifyModal me={session.username} peer={verifyPeer} myKey={session.publicKey}
          peerKey={store.partnerKeys.get(verifyPeer)!} onClose={() => setVerifyPeer(null)} />
      )}
      {settingsOpen && <SettingsModal themeId={themeId} onTheme={setThemeId} ownPhotoUrl={ownPhotoUrl} onPhotoBroadcast={broadcastPhoto} onClose={() => setSettingsOpen(false)} />}
      {groupOpen && <NewGroupModal onCreate={createGroup} onClose={() => setGroupOpen(false)} />}
      {callRef.current && callRef.current.state !== "idle" && callRef.current.peer && (
        <CallOverlay mgr={callRef.current} seed={store.partnerKeys.get(callRef.current.peer) ?? callRef.current.peer}
          cfg={pcfg(callRef.current.peer)} remoteStream={remoteStream} />
      )}
    </div>
  );
}
