import type { ChatMessage } from "../store.js";
import { isGroupConv } from "./conversation.js";

export interface MessageHit { convId: string; message: ChatMessage; }

// Search happens entirely on the client over already-decrypted messages, so the
// server is never involved and queries never leave the device.

export function matchesQuery(text: string, q: string): boolean {
  return text.toLowerCase().includes(q.toLowerCase());
}

/** Conversation ids whose display name matches the query. */
export function searchConversations(names: Map<string, string>, q: string): string[] {
  const query = q.trim(); if (!query) return [];
  const out: string[] = [];
  for (const [convId, name] of names) if (matchesQuery(name, query)) out.push(convId);
  return out;
}

/** Text-message hits across all conversations, newest first, capped. */
export function searchMessages(messages: Map<string, ChatMessage[]>, q: string, limit = 40): MessageHit[] {
  const query = q.trim(); if (!query) return [];
  const hits: MessageHit[] = [];
  for (const [convId, list] of messages) {
    for (const m of list) {
      if (m.kind === "text" && m.text && matchesQuery(m.text, query)) hits.push({ convId, message: m });
    }
  }
  hits.sort((a, b) => b.message.createdAt - a.message.createdAt);
  return hits.slice(0, limit);
}

export function convDisplayName(convId: string, groupName?: string): string {
  return isGroupConv(convId) ? (groupName ?? "Group") : "@" + convId;
}
