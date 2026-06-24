import { useState } from "react";
import { fetchPublicKey } from "../api.js";
import { useStore } from "../store.js";
import { IconClose, IconPlus, IconCheck } from "./icons.js";

export function NewGroupModal({ onCreate, onClose }:
  { onCreate: (name: string, members: string[]) => void; onClose: () => void }) {
  const store = useStore();
  const me = store.session!.username;
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [members, setMembers] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function addMember() {
    const h = handle.trim().replace(/^@/, "");
    if (!h) return;
    if (h === me) { setErr("You are already in the group."); return; }
    if (members.includes(h)) { setErr("Already added."); return; }
    setBusy(true); setErr(null);
    try {
      const k = await fetchPublicKey(h);
      store.partnerKeys.set(h, k.publicKey);
      setMembers(m => [...m, h]); setHandle("");
    } catch { setErr(`No one goes by @${h}.`); }
    finally { setBusy(false); }
  }

  function create() {
    if (!name.trim() || members.length === 0) return;
    onCreate(name.trim(), members);
  }

  return (
    <div className="modal-scrim" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <header className="modal-head">
          <span className="modal-title">New group</span>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><IconClose /></button>
        </header>

        <div className="set-block" style={{ marginTop: 18 }}>
          <span className="set-label">Group name</span>
          <input className="g-input" placeholder="e.g. Weekend plans" value={name}
                 onChange={e => setName(e.target.value)} autoFocus />
        </div>

        <div className="set-block">
          <span className="set-label">Members</span>
          <div className="g-add">
            <input className="g-input" placeholder="@handle" value={handle}
                   onChange={e => { setHandle(e.target.value); setErr(null); }}
                   onKeyDown={e => e.key === "Enter" && addMember()} />
            <button className="primary sm" onClick={addMember} disabled={busy || !handle.trim()}><IconPlus size={15} /></button>
          </div>
          {err && <div className="err">{err}</div>}
          {members.length > 0 && (
            <div className="chips">
              {members.map(m => (
                <span key={m} className="chip" onClick={() => setMembers(x => x.filter(y => y !== m))}>
                  @{m} <IconClose size={13} />
                </span>
              ))}
            </div>
          )}
        </div>

        <button className="primary" style={{ marginTop: 22, width: "100%" }}
                onClick={create} disabled={!name.trim() || members.length === 0}>
          <IconCheck size={16} /> Create group ({members.length + 1})
        </button>
      </div>
    </div>
  );
}
