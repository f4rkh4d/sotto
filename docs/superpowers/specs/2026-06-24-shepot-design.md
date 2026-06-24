# Shepot — secret E2E web messenger

**Date:** 2026-06-24
**Status:** Approved design

## Goal

An "awesome" privacy-first web messenger. Register with username + password (no
phone, no email). End-to-end encrypted 1:1 chats, realtime delivery, disappearing
messages, and an ephemeral "secret chat" mode. The server never sees plaintext and
never sees a user's private key.

## Stack

- **Backend:** Node + Fastify, `ws` for WebSocket, `better-sqlite3` for storage.
- **Frontend:** Vite + React + TypeScript.
- **Auth:** Argon2id password hashing, JWT session tokens.
- **Crypto:** `libsodium-wrappers` in the browser (X25519 `crypto_box`,
  `secretbox`, Argon2id KDF).

Rejected: Matrix/Signal-protocol libs (overkill for MVP), Postgres+Redis (SQLite
suffices), double-ratchet (deferred — see Non-Goals).

## Security model

1. **Registration.** Client picks `username` + `password`. From the password,
   Argon2id derives two independent keys:
   - `authKey` — sent to server, hashed again server-side (Argon2id), used to log in.
   - `wrapKey` — **never leaves the browser**, used to encrypt the private key.
2. **Identity keys.** On registration the client generates an X25519 keypair.
   - `publicKey` → stored on server in plaintext, served to chat partners.
   - `privateKey` → encrypted with `wrapKey` (`secretbox`), the resulting blob is
     stored on the server. Server only ever holds the encrypted blob.
3. **Login from any device.** Client re-derives `authKey`/`wrapKey` from password,
   authenticates, downloads its encrypted private-key blob, unwraps it locally.
4. **Messaging.** Sender encrypts each message with `crypto_box(plaintext,
   nonce, recipientPub, senderPriv)`. Server stores/relays ciphertext only.
   Recipient decrypts with `crypto_box_open`.
5. **Disappearing messages.** Each message carries a TTL. Server purges expired
   rows on a timer; client hides them once expired.
6. **Secret chat.** Ephemeral mode: messages are **never written to the DB** —
   only relayed between currently-online parties. Forced short TTL. Screenshot
   warning shown. If recipient offline, message is dropped (not queued).

### Threat model boundary

Server is "honest-but-curious": it can see who talks to whom and message timing
(metadata), but never plaintext or private keys. Forward secrecy (double-ratchet)
is a documented Non-Goal for MVP; a leaked long-term key would expose past
ciphertext. Acceptable for v1, flagged for v2.

## Architecture

```
server/
  db.ts         SQLite schema + migrations
  auth.ts       register/login, Argon2id, JWT issue/verify
  keys.ts       store/serve public keys + encrypted private-key blobs
  messages.ts   accept/store/relay ciphertext, TTL purge loop
  ws.ts         WebSocket: auth handshake, presence, realtime delivery
  index.ts      Fastify app wiring + route registration
client/
  crypto.ts     libsodium: KDF, keygen, wrap/unwrap, encrypt/decrypt
  api.ts        REST client + WS connection manager
  store.ts      app state (session, chats, messages)
  ui/
    Register.tsx  Login.tsx  ChatList.tsx  ChatView.tsx  SecretChat.tsx
```

### Data flow (normal message)

`ChatView` send → `crypto.encrypt(text, partnerPub)` → WS frame to server →
`messages.ts` persists ciphertext + TTL → `ws.ts` pushes to recipient if online →
recipient `crypto.decrypt` → render.

### Data flow (secret message)

Same up to the server, but `messages.ts` skips persistence and `ws.ts` relays
only to an online recipient; otherwise drops.

## Data model (SQLite)

- `users(id, username UNIQUE, auth_hash, created_at)`
- `keys(user_id, public_key, encrypted_private_key, nonce)`
- `messages(id, sender_id, recipient_id, ciphertext, nonce, ttl_expires_at, created_at)`
  — secret-mode messages never inserted.
- `sessions` — JWT is stateless; table only for revocation list (optional v1).

## API surface

- `POST /register` — `{username, authKey, publicKey, encryptedPrivateKey, nonce}` → JWT
- `POST /login` — `{username, authKey}` → `{jwt, encryptedPrivateKey, nonce}`
- `GET /users/:username/key` — partner public key
- `WS /ws` — frames: `auth`, `presence`, `message`, `secret`, `ack`, `typing`

## Error handling

- Wrong password → `authKey` mismatch → 401, generic "invalid credentials".
- Unknown recipient / missing public key → send blocked client-side with notice.
- Decrypt failure → message shown as "cannot decrypt" rather than crashing.
- WS drop → client auto-reconnects with exponential backoff, replays unsent queue
  (normal messages only; secret messages are not queued).

## Testing

- Crypto round-trip: wrap/unwrap private key, encrypt/decrypt message (unit).
- Auth: register → login → wrong password rejected (integration).
- Messages: store + TTL purge removes expired rows; secret messages never persisted.
- WS: two clients exchange an E2E message end to end (integration).

## Non-Goals (MVP)

Group chats, voice/video, file/image attachments, forward secrecy
(double-ratchet), multi-device history sync, message search. Architecture does not
preclude any of these.

## Audience & compliance

Target users: EU + USA. Implications:
- **English-first UI** (i18n-ready strings, English default; no other locale in MVP).
- **GDPR-friendly by construction:** no phone, no email, no plaintext content, no
  private keys readable by the server — minimal personal data collected. Only PII
  is a self-chosen username. Account deletion purges user rows + keys + messages.
- No infra/provider names exposed on any user-facing or legal page.

## UI direction

"Wow" tier: dark, cinematic, privacy-coded aesthetic. Applied via a dedicated
design skill after the implementation plan is written.
