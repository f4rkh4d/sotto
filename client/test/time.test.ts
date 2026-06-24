import { describe, it, expect } from "vitest";
import { relativeTime, secondsLeft } from "../src/lib/time.js";

const NOW = 1_000_000_000_000;

describe("relativeTime", () => {
  it("labels recent, minutes, hours, days", () => {
    expect(relativeTime(NOW, NOW)).toBe("now");
    expect(relativeTime(NOW - 5 * 60_000, NOW)).toBe("5m");
    expect(relativeTime(NOW - 3 * 3_600_000, NOW)).toBe("3h");
    expect(relativeTime(NOW - 2 * 86_400_000, NOW)).toBe("2d");
  });
});

describe("secondsLeft", () => {
  it("counts down and clamps at zero", () => {
    expect(secondsLeft(NOW + 10_000, NOW)).toBe(10);
    expect(secondsLeft(NOW - 5_000, NOW)).toBe(0);
  });
});
