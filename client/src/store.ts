import { createContext, useContext } from "react";
import type { Session } from "./api.js";

export interface ChatMessage {
  id: string; from: string; to: string; text: string;
  mine: boolean; secret: boolean; expiresAt: number | null; createdAt: number;
  status?: "sent" | "delivered";
}
export interface StoreState {
  session: Session | null;
  logout: () => void;
  partnerKeys: Map<string, string>;     // username -> publicKey b64
  messages: Map<string, ChatMessage[]>; // peer username -> messages
  unread: Map<string, number>;          // peer username -> unread count
  online: Set<string>;                  // usernames currently online
  typing: Set<string>;                  // peers currently typing
}
export const StoreContext = createContext<StoreState | null>(null);
export function useStore(): StoreState {
  const s = useContext(StoreContext);
  if (!s) throw new Error("StoreContext missing");
  return s;
}

/** Most recent activity timestamp for a peer, for sorting the conversation list. */
export function lastActivity(messages: ChatMessage[]): number {
  return messages.length ? messages[messages.length - 1].createdAt : 0;
}
