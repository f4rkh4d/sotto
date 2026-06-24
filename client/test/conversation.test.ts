import { describe, it, expect } from "vitest";
import { groupConvId, isGroupConv, groupIdOf } from "../src/lib/conversation.js";

describe("conversation ids", () => {
  it("round-trips a group id", () => {
    const cid = groupConvId("abc-123");
    expect(isGroupConv(cid)).toBe(true);
    expect(groupIdOf(cid)).toBe("abc-123");
  });
  it("treats a bare handle as a DM", () => {
    expect(isGroupConv("mara.k")).toBe(false);
  });
});
