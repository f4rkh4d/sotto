import { useState } from "react";
import { register, type Session } from "../api.js";
import { IconLock } from "./icons.js";
import { AuthShell } from "./AuthShell.js";

export function Register({ onAuthed, onSwitch }: { onAuthed: (s: Session) => void; onSwitch: () => void }) {
  const [username, setU] = useState(""); const [password, setP] = useState("");
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { onAuthed(await register(username.trim(), password)); }
    catch (x: any) { setErr(x.message === "username taken" ? "That handle is taken." : x.message); }
    finally { setBusy(false); }
  }

  return (
    <AuthShell
      heading="Talk like no one is listening."
      sub="Your keys are forged on this device and never leave it. We store ciphertext, nothing we could read."
    >
      <form className="auth-form" onSubmit={submit}>
        <label>
          <span>Handle</span>
          <input placeholder="e.g. mara.k" value={username} onChange={e => setU(e.target.value)} autoFocus required />
        </label>
        <label>
          <span>Password</span>
          <input placeholder="Unlocks your keys" type="password" value={password} onChange={e => setP(e.target.value)} required />
          <em className="hint">No recovery. Forget it and the keys are gone for good.</em>
        </label>
        {err && <div className="err" role="alert">{err}</div>}
        <button className="primary" disabled={busy || !username || !password}>
          <IconLock size={17} /> {busy ? "Forging keys" : "Create account"}
        </button>
        <button type="button" className="link" onClick={onSwitch}>I already have an account</button>
      </form>
    </AuthShell>
  );
}
