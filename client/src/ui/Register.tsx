import { useState } from "react";
import { register } from "../api.js";
import { useStore } from "../store.js";

export function Register({ onSwitch }: { onSwitch: () => void }) {
  const { setSession } = useStore();
  const [username, setU] = useState(""); const [password, setP] = useState("");
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { setSession(await register(username.trim(), password)); }
    catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  }

  return (
    <div className="auth-wrap">
      <form className="auth" onSubmit={submit}>
        <div className="mark">shepot</div>
        <h1>Speak in whispers.</h1>
        <p className="tagline">End-to-end encrypted. No phone. No email. No trace.</p>
        <input placeholder="username" value={username} onChange={e => setU(e.target.value)} autoFocus required />
        <input placeholder="password" type="password" value={password} onChange={e => setP(e.target.value)} required />
        {err && <div className="err">{err}</div>}
        <button disabled={busy}>{busy ? "Forging your keys…" : "Create account"}</button>
        <button type="button" className="link" onClick={onSwitch}>I already have an account</button>
      </form>
    </div>
  );
}
