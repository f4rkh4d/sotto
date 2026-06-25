import { useMemo } from "react";
import { safetyNumber } from "../lib/safety.js";
import { useStore } from "../store.js";
import { Avatar } from "./Avatar.js";
import { IconClose, IconShield } from "./icons.js";

export function VerifyModal({ me, peer, myKey, peerKey, onClose }:
  { me: string; peer: string; myKey: string; peerKey: string; onClose: () => void }) {
  const store = useStore();
  const number = useMemo(() => safetyNumber(myKey, peerKey), [myKey, peerKey]);
  const groups = number.split(" ");
  const pp = store.profiles.get(peer);

  return (
    <div className="modal-scrim" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <header className="modal-head">
          <span className="modal-title"><IconShield size={18} /> Verify {peer}</span>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><IconClose /></button>
        </header>
        <div className="verify-pair">
          <div><Avatar seed={myKey} style={store.session?.genStyle} accent={store.session?.genAccent} label={me} size={44} /><span>{me}</span></div>
          <div><Avatar seed={peerKey} style={pp?.style} accent={pp?.accent} label={peer} size={44} /><span>{peer}</span></div>
        </div>
        <div className="safety-grid">
          {groups.map((g, i) => <span key={i} className="safety-cell">{g}</span>)}
        </div>
        <p className="verify-note">
          Read these numbers aloud together, or compare them side by side in person.
          If they match, no one is intercepting this conversation. If they differ, stop talking.
        </p>
      </div>
    </div>
  );
}
