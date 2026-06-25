import type { TurnResult } from "../../../shared/types.js";

// 1:1 audio calling over WebRTC. Signaling (offer/answer/ICE) is relayed through
// the existing WebSocket; media is peer-to-peer (or via our coturn TURN relay)
// and DTLS-SRTP encrypted by the browser.

export type CallState = "idle" | "calling" | "ringing" | "connecting" | "connected" | "ended";

type Signal =
  | { t: "call-offer"; to: string; sdp: string }
  | { t: "call-answer"; to: string; sdp: string }
  | { t: "call-ice"; to: string; candidate: string }
  | { t: "call-end"; to: string };

export class CallManager {
  private pc: RTCPeerConnection | null = null;
  private local: MediaStream | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  private pendingOffer: string | null = null;
  peer: string | null = null;
  state: CallState = "idle";
  muted = false;

  constructor(
    private jwt: string,
    private send: (s: Signal) => void,
    private onChange: () => void,
    private onRemote: (stream: MediaStream) => void
  ) {}

  private set(state: CallState) { this.state = state; this.onChange(); }

  private async iceConfig(): Promise<RTCConfiguration> {
    try {
      const res = await fetch("/api/turn", { headers: { authorization: `Bearer ${this.jwt}` } });
      if (res.ok) { const t = await res.json() as TurnResult; return { iceServers: t.iceServers }; }
    } catch { /* fall through */ }
    return { iceServers: [{ urls: ["stun:stun.l.google.com:19302"] }] };
  }

  private async makePc(): Promise<RTCPeerConnection> {
    const pc = new RTCPeerConnection(await this.iceConfig());
    pc.onicecandidate = e => { if (e.candidate && this.peer) this.send({ t: "call-ice", to: this.peer, candidate: JSON.stringify(e.candidate) }); };
    pc.ontrack = e => this.onRemote(e.streams[0]);
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") this.set("connected");
      if (pc.connectionState === "failed" || pc.connectionState === "disconnected") this.end(false);
    };
    this.pc = pc;
    return pc;
  }

  private async mic(): Promise<MediaStream> {
    this.local = await navigator.mediaDevices.getUserMedia({ audio: true });
    return this.local;
  }

  /** Place an outgoing call. */
  async start(peer: string): Promise<void> {
    this.peer = peer; this.set("calling");
    try {
      const stream = await this.mic();
      const pc = await this.makePc();
      stream.getTracks().forEach(t => pc.addTrack(t, stream));
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.send({ t: "call-offer", to: peer, sdp: JSON.stringify(offer) });
    } catch { this.end(true); }
  }

  /** An incoming offer arrived - ring, do not answer yet. */
  incoming(from: string, sdp: string): void {
    if (this.state !== "idle") { this.send({ t: "call-end", to: from }); return; }
    this.peer = from; this.pendingOffer = sdp; this.set("ringing");
  }

  /** Accept the ringing call. */
  async accept(): Promise<void> {
    if (!this.peer || !this.pendingOffer) return;
    this.set("connecting");
    try {
      const stream = await this.mic();
      const pc = await this.makePc();
      stream.getTracks().forEach(t => pc.addTrack(t, stream));
      await pc.setRemoteDescription(JSON.parse(this.pendingOffer));
      this.flushIce();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.send({ t: "call-answer", to: this.peer, sdp: JSON.stringify(answer) });
      this.pendingOffer = null;
    } catch { this.end(true); }
  }

  async onAnswer(sdp: string): Promise<void> {
    if (!this.pc) return;
    await this.pc.setRemoteDescription(JSON.parse(sdp));
    this.flushIce();
    this.set("connecting");
  }

  async onIce(candidate: string): Promise<void> {
    const cand = JSON.parse(candidate) as RTCIceCandidateInit;
    if (this.pc && this.pc.remoteDescription) await this.pc.addIceCandidate(cand).catch(() => {});
    else this.pendingIce.push(cand);
  }

  private flushIce() {
    if (!this.pc) return;
    for (const c of this.pendingIce.splice(0)) this.pc.addIceCandidate(c).catch(() => {});
  }

  toggleMute(): void {
    this.muted = !this.muted;
    this.local?.getAudioTracks().forEach(t => { t.enabled = !this.muted; });
    this.onChange();
  }

  /** Hang up / decline. notify=true sends call-end to the peer. */
  end(notify: boolean): void {
    if (notify && this.peer && this.state !== "idle" && this.state !== "ended") this.send({ t: "call-end", to: this.peer });
    this.pc?.close(); this.pc = null;
    this.local?.getTracks().forEach(t => t.stop()); this.local = null;
    this.pendingIce = []; this.pendingOffer = null; this.muted = false;
    this.set("ended");
    setTimeout(() => { if (this.state === "ended") { this.peer = null; this.set("idle"); } }, 400);
  }

  remoteEnded(): void { this.end(false); }
}
