# Shepot

A privacy-first web messenger. Register with a username and password, then chat
1:1 with end-to-end encryption, disappearing messages, and an ephemeral
secret-chat mode. The server only ever sees ciphertext, and never sees your
private key.

## Privacy model

- Registration takes a **username + password only**. No phone, no email.
- From your password the browser derives two keys with Argon2id: an `authKey`
  (sent to the server to log in) and a `wrapKey` that **never leaves your
  device**.
- Your X25519 identity keypair is generated in the browser. The public key is
  uploaded; the private key is encrypted with `wrapKey` before upload, so the
  server stores only an opaque blob it cannot read.
- Messages are sealed with `crypto_box` under the recipient's public key. The
  server stores and relays ciphertext, nothing else.
- **Disappearing messages** carry a TTL; the server purges them on a timer and
  the client hides them once expired.
- **Secret chats** are never written to disk: they relay only while both parties
  are online and are dropped if the recipient is offline.

The server is honest-but-curious: it can see who talks to whom and when, but not
what is said. Forward secrecy (double-ratchet) is not yet implemented.

## Stack

- Server: Node + Fastify + `ws` + SQLite (`better-sqlite3`), Argon2id, JWT.
- Client: Vite + React + TypeScript, `libsodium-wrappers-sumo` for crypto.

## Develop

```bash
npm install

# terminal 1 - API + WebSocket on :3300
npm run dev --workspace @shepot/server

# terminal 2 - Vite dev server on :5173 (proxies /api and /ws to :3300)
npm run dev --workspace @shepot/client
```

Open `http://localhost:5173`, create two accounts in two browser profiles, and
message between them.

## Test

```bash
npm test --workspace @shepot/server   # db, auth, keys, messages, http, ws
npm test --workspace @shepot/client   # crypto round-trips, backoff
```

## Build

```bash
npm run build --workspace @shepot/server
npm run build --workspace @shepot/client
npm start --workspace @shepot/server  # serves the API; host client/dist statically
```

## Environment

| Var          | Default              | Purpose                          |
| ------------ | -------------------- | -------------------------------- |
| `PORT`       | `3300`               | Server listen port               |
| `DB_PATH`    | `shepot.db`          | SQLite file path                 |
| `JWT_SECRET` | `dev-secret-change-me` | Session signing secret (set in prod) |
