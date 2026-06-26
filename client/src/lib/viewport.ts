import { useEffect, useState } from "react";

// How far the composer must lift so it sits above the on-screen keyboard:
// the part of the layout viewport the visual viewport no longer covers.
export function keyboardInset(
  vv: { height: number; offsetTop: number } | null,
  innerHeight: number
): number {
  if (!vv) return 0;
  return Math.max(0, innerHeight - vv.height - vv.offsetTop);
}

export function useViewportInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setInset(keyboardInset(vv, window.innerHeight));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => { vv.removeEventListener("resize", update); vv.removeEventListener("scroll", update); };
  }, []);
  return inset;
}
