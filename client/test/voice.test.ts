import { describe, it, expect } from "vitest";
import { formatDuration, pickMime } from "../src/lib/voice.js";

describe("formatDuration", () => {
  it("formats seconds as m:ss", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(9)).toBe("0:09");
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(125.6)).toBe("2:06");
  });
});

describe("pickMime", () => {
  it("picks the first supported candidate", () => {
    expect(pickMime(m => m === "audio/webm", ["audio/webm;codecs=opus", "audio/webm"])).toBe("audio/webm");
    expect(pickMime(() => false)).toBe("audio/webm");
  });
});
