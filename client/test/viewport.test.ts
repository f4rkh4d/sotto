import { describe, it, expect } from "vitest";
import { keyboardInset } from "../src/lib/viewport.js";

describe("keyboardInset", () => {
  it("is zero with no visualViewport", () => {
    expect(keyboardInset(null, 800)).toBe(0);
  });
  it("equals the hidden area when keyboard is open", () => {
    expect(keyboardInset({ height: 500, offsetTop: 0 }, 800)).toBe(300);
  });
  it("never goes negative", () => {
    expect(keyboardInset({ height: 900, offsetTop: 0 }, 800)).toBe(0);
  });
});
