import { useState } from "react";
import { login, type Session } from "../api.js";
import { IconLock } from "./icons.js";
import { AuthShell } from "./AuthShell.js";

export function Login({ onAuthed, onSwitch }: { onAuthed: (s: Session) => void; onSwitch: () => void }) {
  const [username, setU] = useState(""); const [password, setP] = useState("");
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { onAuthed(await login(username.trim(), password)); }
    catch { setErr("Wrong handle or password."); }
    finally { setBusy(false); }
  }

  return (
    <AuthShell
      heading="Pick up where you left off."
      sub="Your password unlocks your keys locally. It never travels, so we cannot reset it."
    >
      <form className="auth-form" onSubmit={submit}>
        <label>
          <span>Handle</span>
          <input placeholder="your handle" value={username} onChange={e => setU(e.target.value)} autoFocus required />
        </label>
        <label>
          <span>Password</span>
          <input placeholder="your password" type="password" value={password} onChange={e => setP(e.target.value)} required />
        </label>
        {err && <div className="err" role="alert">{err}</div>}
        <button className="primary" disabled={busy || !username || !password}>
          <IconLock size={17} /> {busy ? "Unlocking" : "Log in"}
        </button>
        <button type="button" className="link" onClick={onSwitch}>Create a new account</button>
      </form>
    </AuthShell>
  );
}
