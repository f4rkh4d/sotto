// Long-press detection for touch context actions. The timing core is a pure
// controller so it can be unit-tested without a DOM.

export function makeLongPressController(onLongPress: () => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const cancel = () => { if (timer) { clearTimeout(timer); timer = null; } };
  return {
    start() { cancel(); timer = setTimeout(() => { timer = null; onLongPress(); }, ms); },
    cancel
  };
}

export function isTouchDevice(): boolean {
  try { return typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches; }
  catch { return false; }
}
