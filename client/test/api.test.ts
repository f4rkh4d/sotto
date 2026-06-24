import { describe, it, expect } from "vitest";
import { backoffDelay } from "../src/api.js";

describe("backoffDelay", () => {
  it("grows exponentially and caps at 30s", () => {
    expect(backoffDelay(0)).toBe(1000);
    expect(backoffDelay(1)).toBe(2000);
    expect(backoffDelay(2)).toBe(4000);
    expect(backoffDelay(10)).toBe(30000);
  });
});
