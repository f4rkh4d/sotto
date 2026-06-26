import { createContext, useContext } from "react";
import type { Session } from "./api.js";

export interface ChatMessage {
  id: string; from: string; to: string; text: string;
  kind: "text" | "image" | "voice" | "video" | "file";
  imageUrl?: string; mime?: string; duration?: number;
  fileName?: string; fileSize?: number;   // for kind "file"
  bytes?: Uint8Array;   // raw decrypted media, kept for persistence (image/voice/video/file)
  replyToId?: string;
  mine: boolean; secret: boolean; expiresAt: number | null; createdAt: number;
  status?: "sent" | "delivered" | "read";
  editedAt?: number;    // set when the message text was edited
}
export interface Reaction { emoji: string; from: string; }
export interface Group { id: string; name: string; members: string[]; }

export type Conv =
  | { kind: "dm"; id: string; peer: string; peerKey: string }
  | { kind: "group"; id: string; group: Group };

export interface StoreState {
  session: Session | null;
  logout: () => void;
  updateProfile: (style: string, accent: number) => void;
  partnerKeys: Map<string, string>;     // username -> publicKey b64
  profiles: Map<string, { style?: string; accent?: number }>; // username -> avatar config
  avatarPhotos: Map<string, string>;    // username -> decrypted photo object URL
  groups: Map<string, Group>;           // groupId -> group
  messages: Map<string, ChatMessage[]>; // convId (handle or "g:<id>") -> messages
  reactions: Map<string, Reaction[]>;   // msgId -> reactions
  pinned: Map<string, string[]>;        // convId -> pinned msgIds
  unread: Map<string, number>;          // convId -> unread count
  online: Set<string>;                  // usernames currently online
  typing: Map<string, Set<string>>;     // convId -> set of peers typing
  accepted: Set<string>;                // convIds accepted as real conversations (not requests)
  pendingOut: Set<string>;              // convIds I started, awaiting the peer to accept
  drafts: Map<string, string>;          // convId -> unsent composer text
  requestPersist: () => void;           // schedule a debounced save of current collections
}
export const StoreContext = createContext<StoreState | null>(null);
export function useStore(): StoreState {
  const s = useContext(StoreContext);
  if (!s) throw new Error("StoreContext missing");
  return s;
}

/** Most recent activity timestamp for a conversation, for sorting the list. */
export function lastActivity(messages: ChatMessage[]): number {
  return messages.length ? messages[messages.length - 1].createdAt : 0;
}
