import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import type { Db } from "./db.js";
import { openDb } from "./db.js";
import { registerUser, loginUser, verifyJwt } from "./auth.js";
import { getPublicKey, setProfile } from "./keys.js";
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

  app.post("/api/profile", async (req, reply) => {
    const auth = req.headers.authorization;
    const token = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
    if (!token) return reply.code(401).send({ error: "unauthorized" });
    let userId: number;
    try { userId = verifyJwt(token, secret).userId; }
    catch { return reply.code(401).send({ error: "unauthorized" }); }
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
