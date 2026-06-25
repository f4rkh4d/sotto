import { describe, it, expect } from "vitest";
import { searchConversations, searchMessages, convDisplayName } from "../src/lib/search.js";
import type { ChatMessage } from "../src/store.js";

function msg(id: string, text: string, createdAt: number, kind: ChatMessage["kind"] = "text"): ChatMessage {
  return { id, from: "x", to: "c", text, kind, mine: false, secret: false, expiresAt: null, createdAt };
}

describe("search", () => {
  it("matches conversation names case-insensitively", () => {
    const names = new Map([["mara.k", "@mara.k"], ["g:1", "Field team"]]);
    expect(searchConversations(names, "field")).toEqual(["g:1"]);
    expect(searchConversations(names, "MARA")).toEqual(["mara.k"]);
    expect(searchConversations(names, "")).toEqual([]);
  });

  it("finds text-message hits newest first, ignoring non-text", () => {
    const messages = new Map<string, ChatMessage[]>([
      ["a", [msg("1", "hello world", 100), msg("2", "photo here", 200, "image")]],
      ["b", [msg("3", "world tour", 300)]]
    ]);
    const hits = searchMessages(messages, "world");
    expect(hits.map(h => h.message.id)).toEqual(["3", "1"]);
  });

  it("formats conversation display names", () => {
    expect(convDisplayName("mara.k")).toBe("@mara.k");
    expect(convDisplayName("g:1", "Field team")).toBe("Field team");
  });
});
