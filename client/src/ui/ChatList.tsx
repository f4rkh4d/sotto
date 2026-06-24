import { useEffect, useRef, useState } from "react";
import { useStore, lastActivity } from "../store.js";
import { WsClient, fetchPublicKey } from "../api.js";
import { decryptMessage } from "../crypto.js";
import { relativeTime } from "../lib/time.js";
import { ChatView } from "./ChatView.js";
import { VerifyModal } from "./VerifyModal.js";
import { SettingsModal } from "./SettingsModal.js";
import { Avatar } from "./Avatar.js";
import { loadThemeId } from "../lib/theme.js";
import { IconSettings, IconPlus } from "./icons.js";

export function ChatList() {
  const store = useStore();
  const session = store.session!;
  const [peer, setPeer] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const [verifyPeer, setVerifyPeer] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [themeId, setThemeId] = useState(loadThemeId());
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [, force] = useState(0);
  const wsRef = useRef<WsClient | null>(null);
  const typingTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const activeRef = useRef<string | null>(null);
  activeRef.current = active;

  useEffect(() => {
    const ws = new WsClient(session.jwt);
    wsRef.current = ws;
    ws.onFrame(async (f) => {
      if (f.t === "presence") {
        if (f.online) store.online.add(f.username); else store.online.delete(f.username);
        force(n => n + 1);
      }
      if (f.t === "ack") {
        for (const list of store.messages.values()) {
          const m = list.find(x => x.id === f.id);
          if (m && m.status === "sent") { m.status = "delivered"; force(n => n + 1); break; }
        }
      }
      if (f.t === "typing" && f.from) {
        const from = f.from;
        store.typing.add(from);
        const prev = typingTimers.current.get(from);
        if (prev) clearTimeout(prev);
        typingTimers.current.set(from, setTimeout(() => { store.typing.delete(from); force(n => n + 1); }, 3500));
        force(n => n + 1);
      }
      if (f.t === "message" || f.t === "secret") {
        const from = f.from!;
        if (!store.partnerKeys.has(from)) {
          try { store.partnerKeys.set(from, (await fetchPublicKey(from)).publicKey); } catch { return; }
        }
        store.typing.delete(from);
        let text = "Cannot decrypt this message.";
        try { text = decryptMessage(f.ciphertext, f.nonce, store.partnerKeys.get(from)!, session.privateKey); } catch { /* keep fallback */ }
        const list = store.messages.get(from) ?? [];
        list.push({
          id: (f as any).id ?? crypto.randomUUID(), from, to: session.username, text,
          mine: false, secret: f.t === "secret",
          expiresAt: f.ttl > 0 ? Date.now() + f.ttl * 1000 : null, createdAt: Date.now()
        });
        store.messages.set(from, list);
        if (activeRef.current !== from) store.unread.set(from, (store.unread.get(from) ?? 0) + 1);
        force(n => n + 1);
      }
    });
    ws.connect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openPeer(name: string) {
    const n = name.trim().replace(/^@/, "");
    if (!n || n === session.username) return;
    if (!store.partnerKeys.has(n)) {
      try { store.partnerKeys.set(n, (await fetchPublicKey(n)).publicKey); }
      catch { setErr(`No one goes by @${n}.`); return; }
    }
    if (!store.messages.has(n)) store.messages.set(n, []);
    store.unread.delete(n);
    setActive(n); setPeer(""); setAdding(false); setErr(null);
  }

  function select(u: string) { store.unread.delete(u); setActive(u); force(n => n + 1); }

  const peers = [...store.messages.keys()].sort(
    (a, b) => lastActivity(store.messages.get(b)!) - lastActivity(store.messages.get(a)!)
  );
  const now = Date.now();

  const totalUnread = [...store.unread.values()].reduce((a, b) => a + b, 0);
  useEffect(() => { document.title = totalUnread > 0 ? `(${totalUnread}) Sotto` : "Sotto - speak in confidence"; }, [totalUnread]);

  return (
    <div className="shell">
      <aside className="sidebar">
        <header className="side-head">
          <div className="me">
            <Avatar seed={session.publicKey} size={34} online />
            <span className="me-name">@{session.username}</span>
          </div>
          <button className="icon-btn" title="Settings" onClick={() => setSettingsOpen(true)} aria-label="Settings"><IconSettings /></button>
        </header>

        {adding ? (
          <div className="newchat">
            <input autoFocus placeholder="@handle" value={peer}
                   onChange={e => { setPeer(e.target.value); setErr(null); }}
                   onKeyDown={e => { if (e.key === "Enter") openPeer(peer); if (e.key === "Escape") { setAdding(false); setErr(null); } }} />
            <button className="primary sm" onClick={() => openPeer(peer)}>Start</button>
          </div>
        ) : (
          <button className="newchat-trigger" onClick={() => setAdding(true)}><IconPlus size={16} /> New conversation</button>
        )}
        {err && <div className="err side-err">{err}</div>}

        <ul className="peers">
          {peers.length === 0 && !adding && (
            <li className="peers-empty">
              <p>Quiet here.</p>
              <span>Start a conversation by handle to begin.</span>
            </li>
          )}
          {peers.map(u => {
            const msgs = store.messages.get(u)!;
            const last = msgs[msgs.length - 1];
            const unread = store.unread.get(u) ?? 0;
            return (
              <li key={u} className={`peer-row ${u === active ? "active" : ""}`} onClick={() => select(u)}
                  style={{ ["--i" as any]: peers.indexOf(u) }}>
                <Avatar seed={store.partnerKeys.get(u) ?? u} size={40} online={store.online.has(u)} />
                <div className="peer-body">
                  <div className="peer-top"><span className="peer-name">@{u}</span>
                    {last && <span className="peer-time">{relativeTime(last.createdAt, now)}</span>}</div>
                  <div className="peer-bottom">
                    <span className="peer-last">
                      {store.typing.has(u) ? <em className="typing-text">typing…</em>
                        : last ? (last.mine ? "You: " : "") + last.text : "No messages yet"}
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
        {active && wsRef.current ? (
          <ChatView
            peer={active} ws={wsRef.current} peerKey={store.partnerKeys.get(active)!}
            onChange={() => force(n => n + 1)} onVerify={() => setVerifyPeer(active)}
          />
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
      {settingsOpen && (
        <SettingsModal themeId={themeId} onTheme={setThemeId} onClose={() => setSettingsOpen(false)} />
      )}
    </div>
  );
}
