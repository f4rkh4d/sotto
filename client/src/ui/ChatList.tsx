import { useEffect, useRef, useState } from "react";
import { useStore, lastActivity, type Conv, type Group } from "../store.js";
import { WsClient, fetchPublicKey } from "../api.js";
import { decryptMessage, unwrapKey, unsealBlob } from "../crypto.js";
import { bytesToObjectUrl } from "../lib/image.js";
import { relativeTime } from "../lib/time.js";
import { groupConvId, isGroupConv, groupIdOf } from "../lib/conversation.js";
import { loadThemeId } from "../lib/theme.js";
import { ChatView } from "./ChatView.js";
import { VerifyModal } from "./VerifyModal.js";
import { SettingsModal } from "./SettingsModal.js";
import { NewGroupModal } from "./NewGroupModal.js";
import { Avatar } from "./Avatar.js";
import { IconSettings, IconPlus, IconUsers } from "./icons.js";
import type { WsFrame } from "../../../shared/types.js";

export function ChatList() {
  const store = useStore();
  const session = store.session!;
  const [peer, setPeer] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const [verifyPeer, setVerifyPeer] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [themeId, setThemeId] = useState(loadThemeId());
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [, force] = useState(0);
  const wsRef = useRef<WsClient | null>(null);
  const typingTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const activeRef = useRef<string | null>(null);
  activeRef.current = active;

  function bump() { force(n => n + 1); }

  async function ensureKey(handle: string): Promise<string | null> {
    if (store.partnerKeys.has(handle)) return store.partnerKeys.get(handle)!;
    try {
      const r = await fetchPublicKey(handle);
      store.partnerKeys.set(handle, r.publicKey);
      store.profiles.set(handle, { style: r.genStyle, accent: r.genAccent });
      return r.publicKey;
    } catch { return null; }
  }

  const pcfg = (h: string) => ({ style: store.profiles.get(h)?.style, accent: store.profiles.get(h)?.accent, label: h });
  const mecfg = { style: session.genStyle, accent: session.genAccent, label: session.username };

  useEffect(() => {
    const ws = new WsClient(session.jwt);
    wsRef.current = ws;
    ws.onFrame(async (f: WsFrame) => {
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
        if (!store.messages.has(cid)) store.messages.set(cid, []);
        for (const m of f.members) if (m !== session.username) ensureKey(m);
        bump();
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

        let kind: "text" | "image" = "text"; let text = ""; let imageUrl: string | undefined; let mime: string | undefined;
        try {
          if (f.kind === "image" && f.keyCipher && f.keyNonce && f.mime) {
            const key = unwrapKey(f.keyCipher, f.keyNonce, senderKey, session.privateKey);
            const bytes = unsealBlob(f.ciphertext, f.nonce, key);
            kind = "image"; mime = f.mime; imageUrl = bytesToObjectUrl(bytes, mime);
          } else {
            text = decryptMessage(f.ciphertext, f.nonce, senderKey, session.privateKey);
          }
        } catch { text = "Cannot decrypt this message."; }

        const list = store.messages.get(cid) ?? [];
        list.push({
          id: (f as any).id ?? crypto.randomUUID(), from, to: cid, text, kind, imageUrl, mime,
          replyToId: (f as any).replyToId,
          mine: false, secret: f.t === "secret",
          expiresAt: f.ttl > 0 ? Date.now() + f.ttl * 1000 : null, createdAt: Date.now()
        });
        store.messages.set(cid, list);
        if (activeRef.current !== cid) store.unread.set(cid, (store.unread.get(cid) ?? 0) + 1);
        bump();
      }
    });
    ws.connect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openPeer(name: string) {
    const n = name.trim().replace(/^@/, "");
    if (!n || n === session.username) return;
    if (!(await ensureKey(n))) { setErr(`No one goes by @${n}.`); return; }
    if (!store.messages.has(n)) store.messages.set(n, []);
    store.unread.delete(n);
    setActive(n); setPeer(""); setAdding(false); setErr(null);
  }

  function createGroup(name: string, members: string[]) {
    const gid = crypto.randomUUID();
    const all = Array.from(new Set([session.username, ...members]));
    const group: Group = { id: gid, name, members: all };
    store.groups.set(gid, group);
    const cid = groupConvId(gid);
    store.messages.set(cid, []);
    for (const m of all) if (m !== session.username) wsRef.current?.sendInvite(m, gid, name, all);
    setGroupOpen(false); setActive(cid); bump();
  }

  function select(cid: string) { store.unread.delete(cid); setActive(cid); bump(); }

  const convs = [...store.messages.keys()].sort(
    (a, b) => lastActivity(store.messages.get(b)!) - lastActivity(store.messages.get(a)!)
  );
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
    const body = last.kind === "image" ? "Photo" : last.text;
    const grp = isGroupConv(cid);
    return (last.mine ? "You: " : grp ? `${last.from}: ` : "") + body;
  }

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

        <div className="side-actions">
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

        <ul className="peers">
          {convs.length === 0 && !adding && (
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
            onChange={bump} onVerify={() => activeConv.kind === "dm" && setVerifyPeer(activeConv.peer)} />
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
      {settingsOpen && <SettingsModal themeId={themeId} onTheme={setThemeId} onClose={() => setSettingsOpen(false)} />}
      {groupOpen && <NewGroupModal onCreate={createGroup} onClose={() => setGroupOpen(false)} />}
    </div>
  );
}
