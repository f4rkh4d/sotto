import { useEffect, useRef, useState } from "react";
import type { CallManager } from "../lib/call.js";
import { formatDuration } from "../lib/voice.js";
import { Avatar } from "./Avatar.js";
import { IconPhone, IconPhoneOff, IconMic, IconMicOff } from "./icons.js";

export function CallOverlay({ mgr, seed, cfg, remoteStream }:
  { mgr: CallManager; seed: string; cfg: { style?: string; accent?: number; label?: string; photoUrl?: string }; remoteStream: MediaStream | null }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [, force] = useState(0);
  const [connectedAt, setConnectedAt] = useState(0);

  useEffect(() => { if (audioRef.current && remoteStream) audioRef.current.srcObject = remoteStream; }, [remoteStream]);
  useEffect(() => {
    if (mgr.state === "connected" && !connectedAt) setConnectedAt(Date.now());
    const t = setInterval(() => force(n => n + 1), 1000);
    return () => clearInterval(t);
  }, [mgr.state, connectedAt]);

  const peer = mgr.peer ?? "";
  const label =
    mgr.state === "calling" ? "Calling…" :
    mgr.state === "ringing" ? "Incoming call" :
    mgr.state === "connecting" ? "Connecting…" :
    mgr.state === "connected" ? formatDuration(connectedAt ? (Date.now() - connectedAt) / 1000 : 0) :
    "Call ended";

  return (
    <div className="call-overlay">
      <audio ref={audioRef} autoPlay />
      <div className="call-card">
        <div className={`call-ava ${mgr.state === "calling" || mgr.state === "ringing" ? "pulsing" : ""}`}>
          <Avatar seed={seed} style={cfg.style} accent={cfg.accent} label={cfg.label} photoUrl={cfg.photoUrl} size={96} />
        </div>
        <div className="call-name">@{peer}</div>
        <div className="call-status">{label}</div>

        <div className="call-controls">
          {mgr.state === "ringing" ? (
            <>
              <button className="call-btn decline" onClick={() => mgr.end(true)} aria-label="Decline"><IconPhoneOff size={24} /></button>
              <button className="call-btn accept" onClick={() => mgr.accept()} aria-label="Accept"><IconPhone size={24} /></button>
            </>
          ) : (
            <>
              <button className={`call-btn mute ${mgr.muted ? "on" : ""}`} onClick={() => mgr.toggleMute()} aria-label="Mute">
                {mgr.muted ? <IconMicOff size={22} /> : <IconMic size={22} />}
              </button>
              <button className="call-btn decline" onClick={() => mgr.end(true)} aria-label="Hang up"><IconPhoneOff size={24} /></button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
