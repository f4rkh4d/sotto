// Local notifications only. Messages are already decrypted on this device, so a
// notification shows the user their own data - nothing is sent to a push server
// (which also sidesteps unreachable push gateways). A short WebAudio chime needs
// no asset file.

const KEY = "sotto.notify";

export function notifyEnabled(): boolean {
  try { return localStorage.getItem(KEY) !== "off"; } catch { return true; }
}
export function setNotifyEnabled(on: boolean): void {
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* noop */ }
}

export function canNotify(): boolean {
  return typeof Notification !== "undefined";
}

export async function requestNotifyPermission(): Promise<boolean> {
  if (!canNotify()) return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  try { return (await Notification.requestPermission()) === "granted"; } catch { return false; }
}

export function showMessageNotification(from: string, body: string): void {
  if (!notifyEnabled() || !canNotify() || Notification.permission !== "granted") return;
  if (!document.hidden) return; // only when the tab is in the background
  try { new Notification(`@${from}`, { body, tag: `sotto:${from}`, icon: "/icon-192.png", silent: true }); } catch { /* noop */ }
}

let ctx: AudioContext | null = null;
export function chime(): void {
  if (!notifyEnabled() || document.hidden === false) { /* still chime when focused? only when hidden */ }
  try {
    const AC = (window.AudioContext || (window as any).webkitAudioContext);
    if (!AC) return;
    ctx = ctx || new AC();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine"; o.frequency.value = 680;
    o.connect(g); g.connect(ctx.destination);
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.start(t); o.stop(t + 0.26);
  } catch { /* autoplay blocked */ }
}
