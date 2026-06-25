// Voice recording via MediaRecorder. The recorded bytes are handed to the same
// hybrid seal-and-wrap scheme as images, so voice notes are end-to-end encrypted.

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

const CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];

/** Pick the first supported mime from candidates, given a support predicate. */
export function pickMime(supported: (m: string) => boolean, candidates = CANDIDATES): string {
  return candidates.find(supported) ?? "audio/webm";
}

export interface VoiceResult { bytes: Uint8Array; mime: string; duration: number; }

export class VoiceRecorder {
  private rec?: MediaRecorder;
  private stream?: MediaStream;
  private chunks: Blob[] = [];
  private started = 0;

  async start(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = pickMime(m => MediaRecorder.isTypeSupported(m));
    this.rec = new MediaRecorder(this.stream, { mimeType: mime });
    this.chunks = [];
    this.rec.ondataavailable = e => { if (e.data.size) this.chunks.push(e.data); };
    this.rec.start();
    this.started = Date.now();
  }

  async stop(): Promise<VoiceResult> {
    const rec = this.rec!;
    const mime = rec.mimeType || "audio/webm";
    const elapsed = (Date.now() - this.started) / 1000;
    return new Promise<VoiceResult>((res) => {
      rec.onstop = async () => {
        const blob = new Blob(this.chunks, { type: mime });
        const bytes = new Uint8Array(await blob.arrayBuffer());
        this.cleanup();
        res({ bytes, mime, duration: elapsed });
      };
      rec.stop();
    });
  }

  cancel() { try { this.rec?.stop(); } catch { /* noop */ } this.cleanup(); }
  private cleanup() { this.stream?.getTracks().forEach(t => t.stop()); this.stream = undefined; this.rec = undefined; }
}
