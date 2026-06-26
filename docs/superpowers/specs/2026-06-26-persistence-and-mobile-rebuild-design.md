# Sotto: History Persistence + Mobile-First Rebuild

Date: 2026-06-26

## Problem

1. **History evaporates.** All app state (messages, contacts, groups, reactions,
   pins, unread) lives in an in-memory `useRef` in `App.tsx`. A page reload or
   tab close wipes everything. For a messenger this is a critical defect.
2. **Mobile is an afterthought.** The layout is a desktop two-pane grid with a
   single `max-width: 720px` breakpoint that collapses it to one column.
   Message tools (`react / reply / pin`) are hover-only and therefore
   unreachable on touch. No keyboard handling, no safe-area insets, composer is
   not anchored, type scale and hit targets are not tuned for phones.

Goal: fix persistence, then rebuild the mobile experience from the ground up as
mobile-first while keeping the distinct hand-built Sotto look, and do a desktop
polish pass.

## Part A — History persistence

### Storage

- New module `client/src/lib/persist.ts` backed by **IndexedDB**, one logical
  store partitioned by username (so multiple identities on one device don't
  collide).
- Records persisted:
  - `messages` (per convId) — text and media
  - `groups`, `partnerKeys`, `profiles`, `pinned`, `reactions`, `unread`
- **Not persisted:** secret-chat messages (ephemeral by design), `typing`,
  `online`, in-flight call state.

### Media

`imageUrl` / voice are `blob:` object URLs that do not survive a reload. We
store the decrypted **bytes + mime** alongside the message and regenerate object
URLs on hydrate. (Bytes are already in memory at receive/send time.)

### Disappearing messages (TTL)

On hydrate, drop any message whose `expiresAt` is already past; keep live ones
with their original `expiresAt` so the countdown resumes correctly.

### Trust model

The identity private key already lives in `localStorage` as plaintext bytes
(`lib/session.ts`, by deliberate XSS-vs-usability tradeoff). History is stored
at IndexedDB at the same trust level. We do **not** claim stronger
"encrypted at rest" than what already exists. Secret chats remain unstored.

### Lifecycle wiring

- **Hydrate:** after `ready` resolves and a session is restored, load the
  per-user snapshot into `collections.current` before first render of the chat
  UI. A short hydrating state is acceptable.
- **Save:** debounced (~400 ms) writer hooked into the existing `bump` /
  `onChange` mutation path so every state change schedules a persist. Coalesce
  rapid changes into one write.
- **Logout:** clears the per-user store (consistent with `freshCollections()`).
- **No limit:** persist full history including media until the user clears it
  (per product decision). Storage growth accepted.

### Failure handling

All IDB access is wrapped; if IndexedDB is unavailable the app degrades to the
current in-memory behavior (no crash), matching how `session.ts` guards
`localStorage`.

## Part B — Mobile-first redesign

Approach: **CSS-led rebuild + small interaction hooks** (keep React structure,
rewrite the mobile layer of `styles.css`, add touch interactions). Chosen over a
full component re-architecture (too large) and a UI kit (off-brand).

### Layout

- True single-surface mobile flow: chat list and conversation are full-screen
  views with a slide transition; desktop retains the two-pane grid.
- Drive the split off viewport, with the existing `show-list` / `show-chat`
  state kept but restyled into real screen transitions.

### Touch interactions

- Replace hover `.msg-tools` with **long-press → action sheet** (React / Reply /
  Pin) on touch devices; keep hover affordance on pointer devices.
- Minimum 44px touch targets across header actions, composer icons, list rows.

### Keyboard + safe area

- Composer anchored to the bottom, lifted above the on-screen keyboard via
  `visualViewport` (new `lib/viewport` hook); thread auto-scrolls to bottom when
  the keyboard opens.
- `env(safe-area-inset-*)` padding for notch / home indicator on header and
  composer.

### Polish (mobile + desktop)

- Type scale lifted to the readability bar (no tiny wide-tracked muted text;
  real contrast).
- Consistent spacing tokens, smoother transitions.
- Composer / TTL / emoji-picker ergonomics reworked for small screens (the
  emoji picker and TTL select are cramped today).
- Desktop refinement pass once mobile is solid.

## Out of scope

- Server-side history storage / multi-device sync (server stays ciphertext-only
  relay).
- Changing the crypto or message protocol.
- New features beyond what exists; this is persistence + UX, not scope creep.

## Success criteria

- Send messages, reload the page → full history (text + photos + voice) is still
  there; secret chats are gone; expired disappearing messages are gone.
- On a phone: composer sits above the keyboard, history does not vanish or jump,
  react/reply/pin reachable by long-press, all targets comfortably tappable,
  text readable, safe areas respected.
- Desktop two-pane experience unchanged or better.
- Existing vitest suites pass; new persistence logic covered by tests.
