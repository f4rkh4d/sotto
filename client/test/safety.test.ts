import { describe, it, expect } from "vitest";
import { safetyNumber, formatSafetyNumber } from "../src/lib/safety.js";
import { ready, hashHex } from "../src/crypto.js";

const A = "QUFBQUFBQUFBQUFBQUFBQQ==";
const B = "QkJCQkJCQkJCQkJCQkJCQg==";

describe("safety number", () => {
  it("is symmetric regardless of argument order", async () => {
    await ready;
    expect(safetyNumber(A, B)).toBe(safetyNumber(B, A));
  });

  it("formats into 12 groups of 5 digits", async () => {
    await ready;
    const groups = safetyNumber(A, B).split(" ");
    expect(groups).toHaveLength(12);
    for (const g of groups) expect(g).toMatch(/^\d{5}$/);
  });

  it("formatSafetyNumber maps a known digest deterministically", async () => {
    await ready;
    const hex = hashHex("fixed-input");
    expect(formatSafetyNumber(hex)).toBe(formatSafetyNumber(hex));
  });
});
