import type { ReactNode } from "react";
import { IconLock, IconTimer, IconShield } from "./icons.js";

const POINTS = [
  { icon: <IconLock size={16} />, t: "End-to-end by default", d: "Every message is sealed to the recipient's key before it leaves you." },
  { icon: <IconTimer size={16} />, t: "Messages that don't linger", d: "Set a timer and they erase themselves from every device and the server." },
  { icon: <IconShield size={16} />, t: "Verify, don't trust", d: "Compare a safety number in person to rule out anyone in the middle." }
];

export function AuthShell({ heading, sub, children }: { heading: string; sub: string; children: ReactNode }) {
  return (
    <div className="auth-grid">
      <section className="auth-brand">
        <div className="brand-top">
          <span className="mark">sotto</span>
          <span className="mark-note">voce</span>
        </div>
        <div className="brand-mid">
          <h1>{heading}</h1>
          <p className="lede">{sub}</p>
        </div>
        <ul className="brand-points">
          {POINTS.map((p, i) => (
            <li key={i} style={{ ["--i" as any]: i }}>
              <span className="pt-ico">{p.icon}</span>
              <div><strong>{p.t}</strong><span>{p.d}</span></div>
            </li>
          ))}
        </ul>
      </section>
      <section className="auth-panel">
        <div className="auth-mobilebrand">
          <span className="mark">sotto</span>
          <span className="mark-note">voce</span>
        </div>
        <div className="panel-inner">{children}</div>
        <footer className="panel-foot">No phone. No email. No tracking.</footer>
      </section>
    </div>
  );
}
