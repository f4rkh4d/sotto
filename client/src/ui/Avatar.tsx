import { useMemo } from "react";
import { avatarUri, type AvatarStyle } from "../lib/avatar.js";

export function Avatar({ seed, style, accent, label, photoUrl, size = 38, online }:
  { seed: string; style?: string; accent?: number; label?: string; photoUrl?: string; size?: number; online?: boolean }) {
  const uri = useMemo(
    () => avatarUri(seed || "?", { style: style as AvatarStyle, accent, label }, size),
    [seed, style, accent, label, size]
  );
  return (
    <span className="avatar" style={{ width: size, height: size }}>
      <img className={photoUrl ? "photo" : ""} src={photoUrl || uri} width={size} height={size} alt="" draggable={false} />
      {online !== undefined && <span className={`presence ${online ? "on" : ""}`} />}
    </span>
  );
}
