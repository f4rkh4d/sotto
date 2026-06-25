import { describe, it, expect } from "vitest";
import { avatarSvg, AVATAR_STYLES } from "../src/lib/avatar.js";

describe("generative avatar", () => {
  it("renders every style as valid svg", () => {
    for (const style of AVATAR_STYLES) {
      const svg = avatarSvg("seedkey", { style, accent: 200, label: "mara.k" }, 48);
      expect(svg.startsWith("<svg")).toBe(true);
      expect(svg).toContain("</svg>");
      expect(svg).toContain('width="48"');
    }
  });

  it("is deterministic for the same seed + config", () => {
    expect(avatarSvg("k", { style: "grid", accent: 158 })).toBe(avatarSvg("k", { style: "grid", accent: 158 }));
  });

  it("accent changes the output", () => {
    expect(avatarSvg("k", { style: "gradient", accent: 10 })).not.toBe(avatarSvg("k", { style: "gradient", accent: 300 }));
  });

  it("initials style uses the label", () => {
    expect(avatarSvg("k", { style: "initials", label: "mara.k" })).toContain(">MK<");
  });
});
