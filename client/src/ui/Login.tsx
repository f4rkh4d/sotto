import { useState } from "react";
import { login } from "../api.js";
import { useStore } from "../store.js";

export function Login({ onSwitch }: { onSwitch: () => void }) {
  const { setSession } = useStore();
  const [username, setU] = useState(""); const [password, setP] = useState("");
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { setSession(await login(username.trim(), password)); }
    catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  }

  return (
    <div className="auth-wrap">
      <form className="auth" onSubmit={submit}>
        <div className="mark">shepot</div>
        <h1>Welcome back.</h1>
        <p className="tagline">Your keys unlock locally. We never see them.</p>
        <input placeholder="username" value={username} onChange={e => setU(e.target.value)} autoFocus required />
        <input placeholder="password" type="password" value={password} onChange={e => setP(e.target.value)} required />
        {err && <div className="err">{err}</div>}
        <button disabled={busy}>{busy ? "Unlocking…" : "Log in"}</button>
        <button type="button" className="link" onClick={onSwitch}>Create a new account</button>
      </form>
    </div>
  );
}
