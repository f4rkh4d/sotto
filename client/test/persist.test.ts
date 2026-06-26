import { describe, it, expect } from "vitest";
import { encodeSnapshot, decodeSnapshot } from "../src/lib/persist.js";
import type { ChatMessage, Group, Reaction } from "../src/store.js";

function msg(p: Partial<ChatMessage>): ChatMessage {
  return { id: "1", from: "a", to: "b", text: "hi", kind: "text", mine: true,
    secret: false, expiresAt: null, createdAt: 1000, ...p };
}

function baseInput(messages: ChatMessage[]) {
  return {
    messages: new Map([["bob", messages]]),
    groups: new Map<string, Group>(), partnerKeys: new Map<string, string>(),
    profiles: new Map(), pinned: new Map<string, string[]>(),
    reactions: new Map<string, Reaction[]>(), unread: new Map<string, number>(),
    accepted: new Set<string>(), pendingOut: new Set<string>(), drafts: new Map<string, string>()
  };
}

describe("snapshot encode/decode", () => {
  it("round-trips plain text messages", () => {
    const input = {
      messages: new Map([["bob", [msg({ id: "m1", text: "hello" })]]]),
      groups: new Map<string, Group>(),
      partnerKeys: new Map([["bob", "KEY"]]),
      profiles: new Map([["bob", { style: "mosaic", accent: 2 }]]),
      pinned: new Map([["bob", ["m1"]]]),
      reactions: new Map<string, Reaction[]>([["m1", [{ emoji: "🔥", from: "bob" }]]]),
      unread: new Map([["bob", 3]]),
      accepted: new Set(["bob"]),
      pendingOut: new Set<string>(),
      drafts: new Map([["bob", "wip"]])
    };
    const snap = encodeSnapshot(input);
    const out = decodeSnapshot(snap, 2000);
    expect(out.messages.get("bob")![0].text).toBe("hello");
    expect(out.partnerKeys.get("bob")).toBe("KEY");
    expect(out.pinned.get("bob")).toEqual(["m1"]);
    expect(out.reactions.get("m1")![0].emoji).toBe("🔥");
    expect(out.unread.get("bob")).toBe(3);
    expect(out.accepted.has("bob")).toBe(true);
    expect(out.drafts.get("bob")).toBe("wip");
  });

  it("never persists secret messages", () => {
    const input = baseInput([msg({ id: "s1", secret: true }), msg({ id: "n1", secret: false })]);
    const snap = encodeSnapshot(input);
    expect(snap.messages["bob"].map(m => m.id)).toEqual(["n1"]);
  });

  it("drops expired disappearing messages on decode", () => {
    const input = baseInput([msg({ id: "live", expiresAt: 5000 }), msg({ id: "dead", expiresAt: 1500 })]);
    const out = decodeSnapshot(encodeSnapshot(input), 2000);
    expect(out.messages.get("bob")!.map(m => m.id)).toEqual(["live"]);
  });

  it("preserves media bytes and drops the stale object URL", () => {
    const input = baseInput([msg({ id: "img", kind: "image", imageUrl: "blob:stale", mime: "image/png", bytes: new Uint8Array([1, 2, 3]) })]);
    const snap = encodeSnapshot(input);
    expect(snap.messages["bob"][0].bytes).toEqual([1, 2, 3]);
    expect((snap.messages["bob"][0] as any).imageUrl).toBeUndefined();
    const out = decodeSnapshot(snap, 0);
    expect(out.messages.get("bob")![0].imageUrl).toBeUndefined();
    expect(out.messages.get("bob")![0].bytes).toEqual(new Uint8Array([1, 2, 3]));
  });
});
