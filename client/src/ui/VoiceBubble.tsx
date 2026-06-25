import { useEffect, useRef, useState } from "react";
import { formatDuration } from "../lib/voice.js";
import { IconPlay, IconPause } from "./icons.js";

// Deterministic little waveform so each note looks distinct without storing one.
function bars(seed: string, n = 28): number[] {
  let h = 0x811c9dc5;
  const out: number[] = [];
  for (let i = 0; i < n; i++) { h ^= seed.charCodeAt(i % seed.length) + i; h = Math.imul(h, 0x01000193); out.push(0.25 + ((h >>> 8) % 100) / 130); }
  return out;
}

export function VoiceBubble({ src, duration, seed }: { src: string; duration?: number; seed: string }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const wave = useState(() => bars(seed))[0];

  useEffect(() => {
    const a = audioRef.current!;
    const onTime = () => setProgress(a.duration ? a.currentTime / a.duration : 0);
    const onEnd = () => { setPlaying(false); setProgress(0); };
    a.addEventListener("timeupdate", onTime); a.addEventListener("ended", onEnd);
    return () => { a.removeEventListener("timeupdate", onTime); a.removeEventListener("ended", onEnd); };
  }, []);

  function toggle() {
    const a = audioRef.current!;
    if (a.paused) { a.play(); setPlaying(true); } else { a.pause(); setPlaying(false); }
  }

  return (
    <div className="voice">
      <audio ref={audioRef} src={src} preload="metadata" />
      <button className="voice-play" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
        {playing ? <IconPause size={16} /> : <IconPlay size={16} />}
      </button>
      <div className="voice-wave">
        {wave.map((v, i) => (
          <span key={i} style={{ height: `${Math.round(v * 100)}%`, opacity: i / wave.length <= progress ? 1 : 0.4 }} />
        ))}
      </div>
      <span className="voice-dur">{formatDuration(duration ?? 0)}</span>
    </div>
  );
}
