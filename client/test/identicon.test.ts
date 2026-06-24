import { describe, it, expect } from "vitest";
import { identiconModel, identiconSvg } from "../src/lib/identicon.js";

describe("identicon", () => {
  it("is deterministic for a seed", () => {
    expect(identiconModel("abc")).toEqual(identiconModel("abc"));
  });

  it("differs across seeds", () => {
    expect(identiconModel("abc")).not.toEqual(identiconModel("xyz"));
  });

  it("is horizontally mirrored", () => {
    const { cells } = identiconModel("mirror-seed");
    for (let row = 0; row < 5; row++) {
      const base = row * 5;
      expect(cells[base + 0]).toBe(cells[base + 4]);
      expect(cells[base + 1]).toBe(cells[base + 3]);
    }
  });

  it("renders an svg with the right dimensions", () => {
    const svg = identiconSvg("seed", 40);
    expect(svg).toContain("<svg");
    expect(svg).toContain('width="40"');
    expect(svg).toContain("</svg>");
  });
});
