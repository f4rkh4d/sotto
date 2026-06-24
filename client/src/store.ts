import { createContext, useContext } from "react";
import type { Session } from "./api.js";

export interface ChatMessage {
  id: string; from: string; to: string; text: string;
  mine: boolean; secret: boolean; expiresAt: number | null; createdAt: number;
}
export interface StoreState {
  session: Session | null;
  setSession: (s: Session | null) => void;
  partnerKeys: Map<string, string>;     // username -> publicKey b64
  messages: Map<string, ChatMessage[]>; // peer username -> messages
  online: Set<string>;                  // usernames currently online
}
export const StoreContext = createContext<StoreState | null>(null);
export function useStore(): StoreState {
  const s = useContext(StoreContext);
  if (!s) throw new Error("StoreContext missing");
  return s;
}
