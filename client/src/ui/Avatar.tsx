import { useMemo } from "react";
import { identiconUri } from "../lib/identicon.js";

export function Avatar({ seed, size = 38, online }: { seed: string; size?: number; online?: boolean }) {
  const uri = useMemo(() => identiconUri(seed || "?", size), [seed, size]);
  return (
    <span className="avatar" style={{ width: size, height: size }}>
      <img src={uri} width={size} height={size} alt="" draggable={false} />
      {online !== undefined && <span className={`presence ${online ? "on" : ""}`} />}
    </span>
  );
}
