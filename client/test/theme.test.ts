import { describe, it, expect } from "vitest";
import { THEMES } from "../src/lib/theme.js";

describe("theme catalogue", () => {
  it("has unique ids and complete swatches", () => {
    const ids = THEMES.map(t => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of THEMES) {
      expect(t.name).toBeTruthy();
      expect(["dark", "light"]).toContain(t.scheme);
      expect(t.swatch.bg).toMatch(/^#[0-9a-f]{6}$/i);
      expect(t.swatch.accent).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it("includes the default charcoal theme first", () => {
    expect(THEMES[0].id).toBe("charcoal");
  });
});
