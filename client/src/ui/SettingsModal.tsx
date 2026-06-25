import { useRef, useState } from "react";
import { useStore } from "../store.js";
import { Avatar } from "./Avatar.js";
import { THEMES, applyTheme } from "../lib/theme.js";
import { AVATAR_STYLES, type AvatarStyle } from "../lib/avatar.js";
import { fileToAvatar } from "../lib/image.js";
import { setOwnPhoto, clearOwnPhoto } from "../lib/ownphoto.js";
import { notifyEnabled, setNotifyEnabled, requestNotifyPermission } from "../lib/notify.js";
import { IconClose, IconCopy, IconCheck, IconLogout, IconImage, IconBell } from "./icons.js";

function shortKey(k: string): string {
  return k.length > 20 ? `${k.slice(0, 10)}…${k.slice(-8)}` : k;
}
const ACCENTS = [158, 200, 222, 264, 320, 350, 28, 45];
const STYLE_NAMES: Record<AvatarStyle, string> = { grid: "Grid", gradient: "Gradient", rings: "Rings", initials: "Initials" };

export function SettingsModal({ themeId, onTheme, ownPhotoUrl, onPhotoBroadcast, onClose }:
  { themeId: string; onTheme: (id: string) => void; ownPhotoUrl?: string; onPhotoBroadcast: () => void; onClose: () => void }) {
  const store = useStore();
  const session = store.session!;
  const [copied, setCopied] = useState<string | null>(null);
  const [notify, setNotify] = useState(notifyEnabled());
  const fileRef = useRef<HTMLInputElement>(null);

  async function toggleNotify() {
    const on = !notify;
    if (on) await requestNotifyPermission();
    setNotifyEnabled(on); setNotify(on);
  }
  const style = (session.genStyle as AvatarStyle) ?? "grid";
  const accent = session.genAccent;

  async function onPickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    try { const a = await fileToAvatar(f); setOwnPhoto(a.bytes, a.mime); onPhotoBroadcast(); }
    catch (x: any) { alert(x.message); }
  }
  function removePhoto() { clearOwnPhoto(); onPhotoBroadcast(); }

  function copy(label: string, value: string) {
    navigator.clipboard?.writeText(value).then(() => {
      setCopied(label); setTimeout(() => setCopied(null), 1400);
    }).catch(() => { /* clipboard blocked */ });
  }
  function pickTheme(id: string) { applyTheme(id); onTheme(id); }
  function setStyle(s: AvatarStyle) { store.updateProfile(s, accent ?? ACCENTS[0]); }
  function setAccent(a: number) { store.updateProfile(style, a); }

  return (
    <div className="modal-scrim" onClick={onClose}>
      <div className="modal settings" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <header className="modal-head">
          <span className="modal-title">Settings</span>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><IconClose /></button>
        </header>

        <div className="set-profile">
          <Avatar seed={session.publicKey} style={style} accent={accent} label={session.username} photoUrl={ownPhotoUrl} size={56} online />
          <div className="set-id">
            <div className="set-handle">@{session.username}</div>
            <button className="copy-row" onClick={() => copy("handle", session.username)}>
              {copied === "handle" ? <><IconCheck size={14} /> Copied</> : <><IconCopy size={14} /> Copy handle</>}
            </button>
          </div>
        </div>

        <div className="set-block">
          <span className="set-label">Photo</span>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPickPhoto} />
          <div className="photo-row">
            <button className="copy-row" onClick={() => fileRef.current?.click()}><IconImage size={14} /> {ownPhotoUrl ? "Change photo" : "Upload photo"}</button>
            {ownPhotoUrl && <button className="copy-row" onClick={removePhoto}><IconClose size={14} /> Remove</button>}
          </div>
          <p className="set-note">Your photo is encrypted to each contact before it is shared - the server never sees it. Remove it to fall back to a generated avatar.</p>
        </div>

        <div className="set-block">
          <span className="set-label">{ownPhotoUrl ? "Fallback avatar" : "Avatar"}</span>
          <div className="avatar-styles">
            {AVATAR_STYLES.map(s => (
              <button key={s} className={`avatar-style ${s === style ? "active" : ""}`} onClick={() => setStyle(s)} title={STYLE_NAMES[s]}>
                <Avatar seed={session.publicKey} style={s} accent={accent} label={session.username} size={48} />
                <span>{STYLE_NAMES[s]}</span>
              </button>
            ))}
          </div>
          <div className="accent-row">
            {ACCENTS.map(a => (
              <button key={a} className={`accent-dot ${a === accent ? "active" : ""}`} onClick={() => setAccent(a)}
                style={{ background: `hsl(${a} 60% 55%)` }} aria-label={`accent ${a}`} />
            ))}
          </div>
          <p className="set-note">Your avatar is generated on your device and shared as a tiny style hint - no image is uploaded.</p>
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
          <span className="set-label">Theme</span>
          <div className="theme-grid">
            {THEMES.map(t => (
              <button key={t.id} className={`theme-card ${t.id === themeId ? "active" : ""}`} onClick={() => pickTheme(t.id)}>
                <span className="theme-swatch" style={{ background: t.swatch.bg }}>
                  <span style={{ background: t.swatch.panel }} />
                  <span style={{ background: t.swatch.accent }} />
                </span>
                <span className="theme-name">{t.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="set-block">
          <span className="set-label">Notifications</span>
          <button className={`toggle-row ${notify ? "on" : ""}`} onClick={toggleNotify}>
            <span className="toggle-label"><IconBell size={16} /> Desktop alerts &amp; sound</span>
            <span className="toggle-switch"><span /></span>
          </button>
          <p className="set-note">Alerts fire only when Sotto is in the background, and stay on this device.</p>
        </div>

        <button className="danger-row" onClick={store.logout}><IconLogout size={16} /> Log out</button>
      </div>
    </div>
  );
}
