/** Short relative time label, e.g. "now", "4m", "2h", "3d", or a date. */
export function relativeTime(ts: number, now: number): string {
  const s = Math.max(0, Math.floor((now - ts) / 1000));
  if (s < 45) return "now";
  const m = Math.floor(s / 60);
  if (m < 60) return m + "m";
  const h = Math.floor(m / 60);
  if (h < 24) return h + "h";
  const d = Math.floor(h / 24);
  if (d < 7) return d + "d";
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Clock time for a message, e.g. "14:07". */
export function clockTime(ts: number): string {
  return new Date(ts).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

/** Remaining whole seconds until expiry, clamped at 0. */
export function secondsLeft(expiresAt: number, now: number): number {
  return Math.max(0, Math.ceil((expiresAt - now) / 1000));
}

/** Day separator label: "Today", "Yesterday", or a written date. */
export function dayLabel(ts: number, now = Date.now()): string {
  const d = new Date(ts).toDateString();
  if (d === new Date(now).toDateString()) return "Today";
  if (d === new Date(now - 86_400_000).toDateString()) return "Yesterday";
  return new Date(ts).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}
