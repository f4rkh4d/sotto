import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "node:http";
import { randomUUID } from "node:crypto";
import type { Db } from "./db.js";
import { verifyJwt } from "./auth.js";
import { getUserId, getUsername } from "./keys.js";
import {
  storeMessage, fetchInbox, deleteMessage, purgeExpired,
  storeInvite, fetchInvites, clearInvites,
  storeAccept, fetchAccepts, clearAccepts
} from "./messages.js";
import { notifyUser } from "./push.js";
import type { WsFrame, MessagePayload } from "../../shared/types.js";

interface Conn { ws: WebSocket; userId: number; username: string; }

export function attachWs(server: Server, db: Db, secret: string) {
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 8 * 1024 * 1024 });
  const online = new Map<number, Conn>();

  const purge = setInterval(() => purgeExpired(db, Date.now()), 10_000);
  wss.on("close", () => clearInterval(purge));

  function send(ws: WebSocket, frame: WsFrame) { ws.send(JSON.stringify(frame)); }

  // Build a delivery payload, stamping sender + timestamps.
  function deliver(m: MessagePayload, from: string, to: string, id: string, createdAt: number): MessagePayload {
    return {
      id, to, from, kind: m.kind ?? "text",
      ciphertext: m.ciphertext, nonce: m.nonce,
      keyCipher: m.keyCipher, keyNonce: m.keyNonce, mime: m.mime, duration: m.duration,
      ttl: m.ttl, groupId: m.groupId, groupName: m.groupName, replyToId: m.replyToId, createdAt
    };
  }

  wss.on("connection", (ws) => {
    let conn: Conn | null = null;

    ws.on("message", (raw) => {
      let frame: WsFrame;
      try { frame = JSON.parse(raw.toString()); } catch { return; }

      if (!conn) {
        if (frame.t !== "auth") return send(ws, { t: "error", message: "auth required" });
        let userId: number;
        try { userId = verifyJwt(frame.jwt, secret).userId; }
        catch { return send(ws, { t: "error", message: "bad token" }); }
        const username = getUsername(db, userId);
        if (!username) return send(ws, { t: "error", message: "unknown user" });
        conn = { ws, userId, username };
        online.set(userId, conn);
        send(ws, { t: "authed", userId });
        // announce this user to everyone else, and send the joiner the current roster
        for (const c of online.values()) {
          if (c.userId === userId) continue;
          send(c.ws, { t: "presence", username, online: true });
          send(ws, { t: "presence", username: c.username, online: true });
        }
        // flush pending group invites, then stored inbox
        for (const inv of fetchInvites(db, userId)) {
          send(ws, { t: "group-invite", to: username, groupId: inv.groupId, name: inv.name, members: inv.members });
        }
        clearInvites(db, userId);
        // flush request-accepts that arrived while this user was offline
        for (const acceptorId of fetchAccepts(db, userId)) {
          const acceptorName = getUsername(db, acceptorId);
          if (acceptorName) send(ws, { t: "request-accept", to: username, from: acceptorName });
        }
        clearAccepts(db, userId);
        for (const m of fetchInbox(db, userId)) {
          const from = getUsername(db, m.senderId) ?? "?";
          send(ws, {
            t: "message", id: m.id, to: username, from, kind: m.kind,
            ciphertext: m.ciphertext, nonce: m.nonce,
            keyCipher: m.keyCipher ?? undefined, keyNonce: m.keyNonce ?? undefined, mime: m.mime ?? undefined,
            ttl: 0, groupId: m.groupId ?? undefined, groupName: m.groupName ?? undefined,
            replyToId: m.replyToId ?? undefined, createdAt: m.createdAt
          });
        }
        return;
      }

      switch (frame.t) {
        case "message": {
          const recipientId = getUserId(db, frame.to);
          if (!recipientId) return send(ws, { t: "error", message: "unknown recipient" });
          const id = frame.id ?? randomUUID();
          const createdAt = Date.now();
          storeMessage(db, {
            id, senderId: conn.userId, recipientId, kind: frame.kind ?? "text",
            ciphertext: frame.ciphertext, nonce: frame.nonce,
            keyCipher: frame.keyCipher, keyNonce: frame.keyNonce, mime: frame.mime, duration: frame.duration,
            groupId: frame.groupId, groupName: frame.groupName, replyToId: frame.replyToId, ttl: frame.ttl, createdAt
          });
          send(ws, { t: "ack", id });
          const peer = online.get(recipientId);
          if (peer) {
            send(peer.ws, { t: "message", ...deliver(frame, conn.username, frame.to, id, createdAt) });
            deleteMessage(db, id); // delivered live, do not keep
          } else {
            // recipient offline: nudge their devices via web push (generic, no content)
            void notifyUser(db, recipientId);
          }
          break;
        }
        case "secret": {
          const recipientId = getUserId(db, frame.to);
          const peer = recipientId ? online.get(recipientId) : null;
          if (peer) {
            const id = frame.id ?? randomUUID();
            send(peer.ws, { t: "secret", ...deliver(frame, conn.username, frame.to, id, Date.now()) });
          }
          // offline -> dropped, never stored
          break;
        }
        case "group-invite": {
          const memberId = getUserId(db, frame.to);
          if (!memberId) break;
          const peer = online.get(memberId);
          if (peer) send(peer.ws, { t: "group-invite", to: frame.to, from: conn.username, groupId: frame.groupId, name: frame.name, members: frame.members });
          else storeInvite(db, { groupId: frame.groupId, memberId, name: frame.name, members: frame.members, createdAt: Date.now() });
          break;
        }
        case "typing": {
          const recipientId = getUserId(db, frame.to);
          const peer = recipientId ? online.get(recipientId) : null;
          if (peer) send(peer.ws, { t: "typing", to: frame.to, from: conn.username, groupId: frame.groupId });
          break;
        }
        case "reaction": {
          const recipientId = getUserId(db, frame.to);
          const peer = recipientId ? online.get(recipientId) : null;
          if (peer) send(peer.ws, { t: "reaction", to: frame.to, from: conn.username, msgId: frame.msgId, emoji: frame.emoji, remove: frame.remove, groupId: frame.groupId });
          break;
        }
        case "profile-photo": {
          const recipientId = getUserId(db, frame.to);
          const peer = recipientId ? online.get(recipientId) : null;
          if (peer) send(peer.ws, { t: "profile-photo", to: frame.to, from: conn.username, ciphertext: frame.ciphertext, nonce: frame.nonce, keyCipher: frame.keyCipher, keyNonce: frame.keyNonce, mime: frame.mime });
          break;
        }
        case "profile-request": {
          const recipientId = getUserId(db, frame.to);
          const peer = recipientId ? online.get(recipientId) : null;
          if (peer) send(peer.ws, { t: "profile-request", to: frame.to, from: conn.username });
          break;
        }
        case "pin": {
          const recipientId = getUserId(db, frame.to);
          const peer = recipientId ? online.get(recipientId) : null;
          if (peer) send(peer.ws, { t: "pin", to: frame.to, from: conn.username, msgId: frame.msgId, unpin: frame.unpin, groupId: frame.groupId });
          break;
        }
        case "request-accept": {
          const recipientId = getUserId(db, frame.to);
          if (!recipientId) break;
          const peer = online.get(recipientId);
          if (peer) send(peer.ws, { t: "request-accept", to: frame.to, from: conn.username });
          else storeAccept(db, conn.userId, recipientId);  // flush when they reconnect
          break;
        }
        case "read": {
          const recipientId = getUserId(db, frame.to);
          const peer = recipientId ? online.get(recipientId) : null;
          if (peer) send(peer.ws, { t: "read", to: frame.to, from: conn.username, msgId: frame.msgId, groupId: frame.groupId });
          break;
        }
        case "edit": {
          const recipientId = getUserId(db, frame.to);
          const peer = recipientId ? online.get(recipientId) : null;
          if (peer) send(peer.ws, { t: "edit", to: frame.to, from: conn.username, msgId: frame.msgId, ciphertext: frame.ciphertext, nonce: frame.nonce, groupId: frame.groupId });
          break;
        }
        case "unsend": {
          const recipientId = getUserId(db, frame.to);
          if (recipientId) {
            // remove from the offline inbox too, so an unsent message never lands
            deleteMessage(db, frame.msgId);
            const peer = online.get(recipientId);
            if (peer) send(peer.ws, { t: "unsend", to: frame.to, from: conn.username, msgId: frame.msgId, groupId: frame.groupId });
          }
          break;
        }
        case "call-offer": case "call-answer": case "call-ice": case "call-end": {
          const recipientId = getUserId(db, frame.to);
          const peer = recipientId ? online.get(recipientId) : null;
          if (peer) send(peer.ws, { ...frame, from: conn.username } as WsFrame);
          break;
        }
        default: break;
      }
    });

    ws.on("close", () => {
      if (conn) {
        online.delete(conn.userId);
        for (const c of online.values()) send(c.ws, { t: "presence", username: conn.username, online: false });
      }
    });
  });

  return { online };
}
