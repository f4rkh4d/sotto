import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import { createHmac } from "node:crypto";
import type { Db } from "./db.js";
import { openDb } from "./db.js";
import { registerUser, loginUser, verifyJwt } from "./auth.js";
import { getPublicKey, setProfile } from "./keys.js";
import { getVapid, saveSubscription, deleteSubscription, takePending, type PushSub } from "./push.js";
import { attachWs } from "./ws.js";
import type { RegisterBody, LoginBody, ProfileBody } from "../../shared/types.js";

export function buildApp(db: Db, secret: string): FastifyInstance {
  const app = Fastify({ logger: false });
  app.register(cors, { origin: true });

  app.post("/api/register", async (req, reply) => {
    try {
      const r = await registerUser(db, req.body as RegisterBody, secret);
      return { jwt: r.jwt };
    } catch (e: any) {
      return reply.code(e.message === "username taken" ? 409 : 400).send({ error: e.message });
    }
  });

  app.post("/api/login", async (req, reply) => {
    try { return await loginUser(db, req.body as LoginBody, secret); }
    catch { return reply.code(401).send({ error: "invalid credentials" }); }
  });

  app.get("/api/users/:username/key", async (req, reply) => {
    const { username } = req.params as { username: string };
    const k = getPublicKey(db, username);
    if (!k) return reply.code(404).send({ error: "not found" });
    return k;
  });

  function requireUser(req: any, reply: any): number | null {
    const auth = req.headers.authorization;
    const token = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
    if (!token) { reply.code(401).send({ error: "unauthorized" }); return null; }
    try { return verifyJwt(token, secret).userId; }
    catch { reply.code(401).send({ error: "unauthorized" }); return null; }
  }

  // Time-limited TURN credentials (coturn use-auth-secret scheme). The shared
  // secret never leaves the server; clients get short-lived username/credential.
  app.get("/api/turn", async (req, reply) => {
    if (requireUser(req, reply) === null) return;
    const turnSecret = process.env.TURN_SECRET;
    const host = process.env.TURN_HOST;
    if (!turnSecret || !host) return reply.code(503).send({ error: "calls unavailable" });
    const expiry = Math.floor(Date.now() / 1000) + 3600;
    const username = `${expiry}:sotto`;
    const credential = createHmac("sha1", turnSecret).update(username).digest("base64");
    return {
      iceServers: [
        { urls: [`stun:${host}:3478`] },
        { urls: [`turn:${host}:3478?transport=udp`, `turn:${host}:3478?transport=tcp`], username, credential }
      ]
    };
  });

  app.get("/api/push/key", async () => {
    return { publicKey: getVapid(db).publicKey };
  });

  app.post("/api/push/subscribe", async (req, reply) => {
    const userId = requireUser(req, reply);
    if (userId === null) return;
    const sub = req.body as PushSub;
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) return reply.code(400).send({ error: "bad subscription" });
    saveSubscription(db, userId, sub);
    return { ok: true };
  });

  // Drained by the external open-egress notifier (hq). Authenticated with a
  // shared key; returns the subscriptions queued for notification and clears
  // the queue. Returns only opaque subscription objects, no message content.
  app.post("/api/push/pending", async (req, reply) => {
    const key = process.env.PUSH_RELAY_KEY;
    if (!key || req.headers["x-relay-key"] !== key) return reply.code(401).send({ error: "unauthorized" });
    return { subscriptions: takePending(db) };
  });

  app.post("/api/push/unsubscribe", async (req, reply) => {
    if (requireUser(req, reply) === null) return;
    const { endpoint } = req.body as { endpoint: string };
    if (endpoint) deleteSubscription(db, endpoint);
    return { ok: true };
  });

  app.post("/api/profile", async (req, reply) => {
    const userId = requireUser(req, reply);
    if (userId === null) return;
    const body = req.body as ProfileBody;
    const style = String(body.genStyle ?? "grid").slice(0, 16);
    const accent = Math.max(0, Math.min(359, Math.round(Number(body.genAccent ?? 0))));
    setProfile(db, userId, style, accent);
    return { ok: true };
  });

  return app;
}

const isEntry = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (isEntry) {
  const db = openDb(process.env.DB_PATH ?? "sotto.db");
  const secret = process.env.JWT_SECRET ?? "dev-secret-change-me";
  const app = buildApp(db, secret);
  const port = Number(process.env.PORT ?? 3300);
  const host = process.env.HOST ?? "0.0.0.0";
  app.listen({ port, host }).then(() => {
    attachWs(app.server, db, secret);
    console.log(`sotto listening on ${host}:${port}`);
  });
}
