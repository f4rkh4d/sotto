import { useState } from "react";
import { useStore } from "../store.js";
import { Avatar } from "./Avatar.js";
import { THEMES, applyTheme } from "../lib/theme.js";
import { IconClose, IconCopy, IconCheck, IconLogout } from "./icons.js";

function shortKey(k: string): string {
  return k.length > 20 ? `${k.slice(0, 10)}…${k.slice(-8)}` : k;
}

export function SettingsModal({ themeId, onTheme, onClose }:
  { themeId: string; onTheme: (id: string) => void; onClose: () => void }) {
  const store = useStore();
  const session = store.session!;
  const [copied, setCopied] = useState<string | null>(null);

  function copy(label: string, value: string) {
    navigator.clipboard?.writeText(value).then(() => {
      setCopied(label); setTimeout(() => setCopied(null), 1400);
    }).catch(() => { /* clipboard blocked */ });
  }

  function pick(id: string) { applyTheme(id); onTheme(id); }

  return (
    <div className="modal-scrim" onClick={onClose}>
      <div className="modal settings" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <header className="modal-head">
          <span className="modal-title">Settings</span>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><IconClose /></button>
        </header>

        <div className="set-profile">
          <Avatar seed={session.publicKey} size={56} online />
          <div className="set-id">
            <div className="set-handle">@{session.username}</div>
            <button className="copy-row" onClick={() => copy("handle", session.username)}>
              {copied === "handle" ? <><IconCheck size={14} /> Copied</> : <><IconCopy size={14} /> Copy handle</>}
            </button>
          </div>
        </div>

        <div className="set-block">
          <span className="set-label">Public key</span>
          <button className="key-row" onClick={() => copy("key", session.publicKey)}>
            <code>{shortKey(session.publicKey)}</code>
            {copied === "key" ? <IconCheck size={15} /> : <IconCopy size={15} />}
          </button>
          <p className="set-note">Share this freely. It is how others encrypt messages to you.</p>
        </div>

        <div className="set-block">
          <span className="set-label">Appearance</span>
          <div className="theme-grid">
            {THEMES.map(t => (
              <button key={t.id} className={`theme-card ${t.id === themeId ? "active" : ""}`} onClick={() => pick(t.id)}>
                <span className="theme-swatch" style={{ background: t.swatch.bg }}>
                  <span style={{ background: t.swatch.panel }} />
                  <span style={{ background: t.swatch.accent }} />
                </span>
                <span className="theme-name">{t.name}</span>
              </button>
            ))}
          </div>
        </div>

        <button className="danger-row" onClick={store.logout}><IconLogout size={16} /> Log out</button>
      </div>
    </div>
  );
}
