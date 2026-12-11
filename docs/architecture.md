> **Language:** English | [日本語](architecture.ja.md)

# Zedi app (rebuild)

Zedi rebuilt on a single Cloudflare Worker: the client (`hono/jsx/dom`), the API (Hono), auth (Better Auth), data (D1) and collaborative editing (Durable Objects) are served together. It targets the web app (PWA) only.

The earlier React app (`src/`, `admin/`, `packages/`, `e2e/` and the `server/*` backend) has been deleted; its code is readable at commit `d523a97`. The remaining features are being built here. Once they are in place, the domains switch to this app. Production holds no data, so there is no data migration. The verification that settled this architecture (measurements and findings) is in [docs/verification.md](verification.md).

## Architecture

One Cloudflare Worker serves everything (`wrangler.jsonc`). The front end and the API share an origin, so no CORS setup or third-party cookies are needed.

| Path                     | Content                                                                                                                                                                                                                                                                                | Technology                                                                                                                                                     |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                      | Redirects to `/notes` (signed out: sign-in page; signed in: notes list)                                                                                                                                                                                                                | 302 from the Worker; the SPA decides what to show                                                                                                              |
| `/api/auth/*`            | Authentication                                                                                                                                                                                                                                                                         | Better Auth (`better-auth/minimal` + Drizzle adapter + D1). Google sign-in (enabled only when credentials are set); outside production, the test IdP as well   |
| `/test-idp/authorize`    | The test IdP's sign-in page                                                                                                                                                                                                                                                            | Forwarded to the test IdP Worker only when the `TEST_IDP` binding exists. Production has no binding, so it answers 404                                         |
| `/api/*`                 | Page list/create/detail, note creation, rename, recolor and visibility (`POST /api/notes`, GET, PATCH and DELETE `/api/notes/:noteId`; the default note cannot be deleted), note members (a member removes themselves to leave), full-text search, mock AI streaming (text / Markdown) | Hono (`src/worker/app.tsx`) + D1. Every route requires a session, with per-note authorization                                                                  |
| `/parties/page-room/:id` | Collaborative editing                                                                                                                                                                                                                                                                  | One Durable Object per page (`PageRoom`). Session and page access are checked on connect, viewers cannot write, and saves project the document text back to D1 |
| `/sw.js`                 | Service worker (offline)                                                                                                                                                                                                                                                               | Built from `src/client/sw/`; see "Offline (PWA)" below                                                                                                         |
| everything else          | The app SPA                                                                                                                                                                                                                                                                            | `hono/jsx/dom` (`src/client/`), served as Static Assets                                                                                                        |

### Sign-in

- **Production signs in with Google only.** It is enabled once the credentials (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`) are set. Anyone with a Google account can sign up. Magic links are gone.
- **Local runs and tests can also use the test IdP**: a small OAuth provider that stands in for Google, running as a separate Worker (`src/testIdp/`, `wrangler.test-idp.jsonc`). Previews and staging will get it with their environments (otomatty/zedi#1157).
  - The app calls it over the `TEST_IDP` service binding and connects it with Better Auth's `genericOAuth`. Browsers only see its sign-in page (`/test-idp/authorize`), which the app forwards on its own origin; tokens and user info are only reachable over the binding.
  - The redirect must go back to the callback on the origin the request arrived on. Signing in needs `TEST_IDP_PASSWORD` from `.dev.vars`, and only `@test.zedi-note.app` addresses can be created.
  - The production environment (`env.production` in `wrangler.jsonc`) has no `TEST_IDP`; a unit test checks this.
- The top level of `wrangler.jsonc` is for local runs (`zedi-app-local`). Deployed environments live under `env` and are only used with `--env`.
- Staging is deployed automatically by [`deploy.yml`](../.github/workflows/deploy.yml) on every push to `main`. Production is manual only: run `deploy.yml` from `main` and select `production`.
- Anyone can see the app screens (static assets) on staging, with `noindex`; the API, realtime, and the test IdP need the passphrase.
- A person enters the passphrase on the app's sign-in screen. Machines send it in the `x-staging-gate` header.
- If the passphrase is not registered, staging answers 503 to every request.
- The implementation is in `src/worker/stagingGate/`.

### Second factor

A Google sign-in only opens the second step: every user needs a passkey or an authenticator app (TOTP) as well, and is encouraged to register both.

- **The session records when it passed the second step** (`session.second_factor_at`). Until then, `/api/*` and the collaborative editing WebSocket (`/parties/*`) answer 403 `second_factor_required`, and so do Better Auth's account endpoints. Starting and finishing the Google sign-in, reading the session, signing out and `/api/second-factor/*` stay open.
- **`/api/second-factor/*` reads the session from D1**, not the five-minute cookie cache, so a session that has ended (signed out, or cleared by the admin's recovery) cannot register, remove or check methods. So do `/api/account/*`, `/api/me` (which decides the screen to show) and the collaborative-editing handshake (`/parties/*`). The rest of `/api/*` still trusts the cache for up to five minutes (otomatty/zedi#1176).
- **Removing a method ends the other sessions.** `DELETE /api/second-factor/passkeys/:id` and `DELETE /api/second-factor/totp` delete every other session of the user in the same D1 batch, only when the method was removed (a 409 or 404 keeps them). `POST /api/second-factor/sessions/end-others` does the same without removing anything; it needs a verified session but no fresh second step, answers 204, and keeps the current session.
- **Open WebSockets follow.** The handshake passes the session ID to the room (`x-zedi-session`, always overwritten by the Worker). The room's 30-second permission check also reads D1 and closes connections whose session is gone with code 4401 `session ended` (4403 stays for revoked access); the editor then re-reads the session and returns to sign-in. If D1 cannot be read, connections stay until the next check.
- **An unverified session lasts ten minutes**; after that it is deleted, the API answers 401 and Better Auth's `get-session` reports no session.
- **The first time, the user registers a passkey (recommended) or an app**, and is then offered the other one.
  - Passkey: `POST /api/second-factor/passkey/registration`, then `…/confirm` with the browser's answer. Verification is SimpleWebAuthn's; the relying party is the app's host name, and challenges are stored per session, expire after five minutes and are used once.
  - App: `POST /api/second-factor/totp/enrollment`, then `…/confirm` with its first code. One app per user. The secret is stored encrypted (XChaCha20-Poly1305 under a key derived from `BETTER_AUTH_SECRET`).
- **Adding a method needs a fresh second step**: Google alone may register the first one only. After that, another can be added only by a session that passed the second step within the last five minutes (read from D1, not the cookie cache); Google alone gets 409 `already_enrolled`, an older session 403 `reverification_required`.
- **Ten recovery codes are shown once**, with the first method before it is confirmed; the user ticks that they saved them first, so a lost confirmation response loses nothing. They belong to the registration that issued them: if two sessions start the first registration at once, confirming one keeps only its codes, and the other cannot finish (the check that the user has no method yet and the write are one statement). They are stored as SHA-256 hashes, and each works once (`POST /api/second-factor/recovery-code/verify`). Adding the second method issues none.
  - The first registration and the security page's renewal screen both offer copy and download buttons (`src/client/ui/RecoveryCodesActions.tsx`). The renewal screen hides them after switching to the new codes. Copying puts just the codes on separate lines. The download is named `zedi-recovery-codes-YYYY-MM-DD.txt` using the device's local date and contains a heading, the issue date, three lines of instructions and the codes (`src/client/lib/recoveryCodesFile.ts`).
- **Afterwards the user passes the second step with the passkey** (`POST /api/second-factor/passkey/authentication`, then `…/verify`), **the app's code** (`POST /api/second-factor/totp/verify`) or a recovery code. A used code is refused even inside its time window, and a passkey whose signature counter went backwards is refused.
- **Five attempts per user per 15 minutes**, counted before the code or passkey is checked; then 429 with `Retry-After`. A successful second step clears the count.
- **The security page manages the methods** (`/settings/security`, "セキュリティ" in the sidebar). It lists the passkeys (name, registration date, last use), the app and how many recovery codes are left (`GET /api/second-factor/methods`). There the user removes a passkey (`DELETE /api/second-factor/passkeys/:id`) or the app (`DELETE /api/second-factor/totp`), adds the missing one, and makes new recovery codes.
- **New recovery codes come in two steps, so a lost response loses no codes**. `POST /api/second-factor/recovery-codes` returns ten new codes and an offer, and changes nothing: the old codes keep working. The offer is sealed (XChaCha20-Poly1305 under a key derived for this purpose), bound to the user and the session, and lasts ten minutes. Once the user ticks that they saved the codes, `POST /api/second-factor/recovery-codes/confirm` switches to them and the old ones stop working. Sending the same offer again changes nothing, so a retry is safe; an expired or foreign offer gets 400 `invalid_offer`.
- **A warning appears when three or fewer recovery codes remain**, including zero (`src/client/lib/lowRecoveryCodes.ts`). The security page shows it in the recovery codes section. Other signed-in pages show a banner linking to the security page (`src/client/lib/useLowRecoveryCodes.ts`, `src/client/App.tsx`). For the banner, the Shell fetches the count from `GET /api/second-factor` only when it opens, when the user leaves the security page or when the connection returns. Window focus does not trigger a fetch because each request reads D1. The banner is hidden while offline, after a failed fetch and on the security page.
- **Changes need the second step within the last five minutes**, the same window as for adding a method (read from D1). An older session gets 403 `reverification_required`, and the page asks for the passkey, the app's code or a recovery code first. A session that has not passed the second step gets 403 `second_factor_required`.
- **The last method cannot be removed**: the server answers 409 `last_factor`. The check that another method exists and the delete are one statement, so two sessions removing the passkey and the app at once cannot both succeed. The page does not offer the removal either.
- **Passkeys need a host name**: WebAuthn does not accept an IP address as the relying party, so at `http://127.0.0.1:8787` only the app is offered. Open `http://localhost:8787` to use passkeys locally.
- **A user who lost every method and every recovery code** is recovered by the admin: after checking who they are, a script clears their second factor in D1 and ends their sessions, and their next Google sign-in registers a new method. See [docs/secondFactorRecovery.md](secondFactorRecovery.md).
- The Better Auth `twoFactor` plugin is not used because it only steps in after password, username and phone sign-ins, never after Google (see otomatty/zedi#1156).

### D1 schema (`migrations/`)

- **Better Auth tables**: `user` / `session` / `account` / `verification` (`session.second_factor_at` is the app's own column)
- **App tables**: `notes` (the sharing boundary, with `visibility` defaulting to `private` and an optional `color` 1-4; NULL uses the color derived from the id), `note_members`, `pages`, `images` (one row per uploaded image; the bytes are in R2), `purge_queue` (page bodies and images waiting to be removed after an account deletion)
- **Second factor**: `passkeys` (credential ID, public key, signature counter), `webauthn_challenges` (one per session and purpose), `totp_factors` (one encrypted secret per user and its last used step), `recovery_codes` (hashes), `second_factor_attempts`
- **Listing**: keyset pagination on the `pages_note_recent (note_id, updated_at DESC, id DESC)` index; no `OFFSET`
- **Counts**: `notes.page_count` is maintained by triggers, so no `COUNT(*)` scans
- **Deleted page ids are never reused**: a trigger on `pages` records every deleted id in `deleted_page_ids`, and page creation answers 409 for those ids. The page's Durable Object keeps its saved text, so reusing the id would expose it to whoever recreated the page
- **Full-text search**: FTS5 with the `trigram` tokenizer, which searches Japanese without a morphological analyzer. It is external-content (no copy of the text) and kept in sync by triggers. It references `pages.seq` (an INTEGER PRIMARY KEY), which unlike an implicit rowid does not change on VACUUM
- **Short terms**: trigram cannot match terms under 3 characters, so those terms alone are filtered with escaped `LIKE`. When a query has no term of 3 or more characters, only the 1,000 most recently updated pages the user can read are searched (`SHORT_SEARCH_RECENT_PAGES`; the response carries `recentOnly: true` and the palette says so). Reason: D1 bills rows read, and a `LIKE` that matches nothing would read every page. The newest 1,000 are taken per note through `pages_note_recent` and then cut across notes, so rows read never reach all pages. The cost is the sum of each note's newest pages (up to 1,000 per note) over at most 60 notes, so up to about 60,000 rows for a user with many notes. It never reads more than before. If the user can read more than 60 notes, only the 60 notes with the newest pages are searched. Any term of 3 or more characters uses FTS5 over all pages, with no limit and no notice

The Drizzle schema (`src/worker/db/schema.ts`) is kept paired with the SQL; FTS5 and the triggers exist only in SQL.
In CI, `schema.worker.test.ts` (`src/worker/db/`) checks this pairing in the `app-test` job, excluding the FTS5 virtual table and triggers.

### Where tables live, and when to split

| Data                                                                  | Where                                                                                                                                      |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Pages, notes, members, links (`page_links`), tags (`page_tags`), pins | D1 (the same database as `pages`)                                                                                                          |
| Page bodies                                                           | One Durable Object per page (`PageRoom`)                                                                                                   |
| Page history and media                                                | The bytes in R2, the metadata in D1 (images today: `images` + R2 `images/<id>`; history is not built yet)                                  |
| Invite links, domain-wide access, billing                             | D1                                                                                                                                         |
| AI usage                                                              | A counter row in D1 (`ai_usage`, one row per user and day today). If concurrent requests miss counts, move it to a Durable Object per user |
| Audit and error logs                                                  | Not in the app's D1; use Workers Logs or Analytics Engine first                                                                            |

Follow this table when adding a table, and update it in the same PR if a placement changes.

Splitting D1:

- **Size**: warn at 5 GB, start splitting at 7 GB (one database is capped at 10 GB).
- **Also watch**: query latency and the cost of rows read.
- **Unit and method**: split by note. First consider one Durable Object (SQLite) per note.

### Images (R2)

- **Binding**: `IMAGES` (R2) in every environment: `zedi-images-local` (local), `zedi-images-staging`, `zedi-images` (production). The table `images` (`id`, `note_id`, `uploaded_by`, `content_type`, `size`, `created_at`) records each upload; the bytes live in R2 under `images/<id>`.
- **`POST /api/notes/:noteId/images`**: the body is the raw image and `Content-Type` its format. Only people who can edit the note's pages may upload (the same check as creating a page): a note the caller cannot see is 404, a viewer 403. The format is decided by the leading bytes (PNG, JPEG, GIF, WebP); anything else, SVG included, or a `Content-Type` that disagrees is 415. Over 10 MB (checked on `Content-Length` and on the bytes actually read) is 413, an empty body 400. The id is a server-generated UUID. R2 is written first and then D1; if D1 fails the R2 object is deleted. 201 `{ id, src: "/api/images/<id>" }`.
- **`GET /api/images/:id`**: only people who can read the note get the image, by the same rules as `access.ts` (owner, member, or a `public` / `unlisted` note); everyone else, unknown ids and objects missing from R2 get 404, so existence is not leaked. The Worker checks access on every request. Headers: the stored `Content-Type`, `X-Content-Type-Options: nosniff`, `Cache-Control: private` (no long-lived cache, so permission changes apply) and `Content-Security-Policy: default-src 'none'; sandbox`. The Service Worker never stores `/api/images/`.
- **Thumbnail**: the first `image` node of a page becomes `pages.thumbnail_url`; `/api/images/<id>` is a same-origin path, so it passes the existing check (https URL or same-origin path only).
- **Deleting a note** removes its `images` rows (cascade), so the images answer 404, but the R2 objects are not cleaned up yet (not handled, the same as [#1241](https://github.com/otomatty/zedi/issues/1241)). Account deletion is the exception: it queues them in `purge_queue` (see Account deletion).
- **Create the buckets before deploying** to a new environment: `bunx wrangler r2 bucket create zedi-images-staging` and `bunx wrangler r2 bucket create zedi-images`. `wrangler deploy` fails while the bucket is missing. The local bucket is created by Wrangler itself.

### Account deletion

- **Where**: the "アカウントを削除" box at the bottom of the security page opens a dialog that lists what will go (the notes the user owns and their pages, the shared ones by name, color and member count, and how many notes they only belong to). The user types their own email address; the delete button works only on a match. `GET /api/account/deletion-summary` feeds the list.
- **`DELETE /api/account`** with `{ email }`: needs a verified session that passed the second step within five minutes (otherwise 403 `reverification_required`, and the dialog asks for the second step before returning), and the address must match the account's (trimmed, case-insensitive; otherwise 400 `email_mismatch`). It runs in one D1 batch: queue the owned notes' pages and images in `purge_queue`, hand images the user uploaded into other people's notes to that note's owner (otherwise the cascade would delete them), then delete the `user` row; everything else follows by cascade. There is no grace period. The response clears this device's session cookies (204); other devices keep a cached session for up to five minutes for the endpoints that still trust the cache ([#1176](https://github.com/otomatty/zedi/issues/1176)).
- **`purge_queue`** (`kind` `room` or `image`, `target`, `attempts`): the page bodies (each page's Durable Object storage) and image files (R2 `images/<id>`) cannot be removed inside the D1 batch. A Cron Trigger (`*/5 * * * *`, inherited by every environment from the top level of `wrangler.jsonc`) calls `scheduled`, which handles up to 50 rows per run in `id` order. A room is cleared by an RPC on `PageRoom` (closes connections, deletes the alarm and all storage) that only the Worker can call; there is no HTTP route. A failed row gets `attempts + 1` and is retried next run; after 10 attempts it stays in the table and is skipped.

### Client

The design tokens in `src/client/styles.css` define the palette, typography, radii and card spacing. IBM Plex Sans JP (used for headings too), IBM Plex Mono and Shippori Mincho B1 (used only for blockquotes in the editor body) load from Google Fonts, with system fallbacks available offline. The components in `src/client/ui/` provide the shared header, buttons, fields and surfaces. The home page and the editor's connections use the same `CardGrid`. On larger screens it fits up to seven columns with a 150px minimum card width. At 640px and below it uses two equal columns.

Every library the client uses is framework-agnostic:

- `@tanstack/query-core` (regular and cursor-based infinite queries) and `@tanstack/virtual-core`, each wrapped in a thin hook
- `@floating-ui/dom`
- Tiptap 3 core (no React binding) + Y.js + `y-partyserver/provider` + `y-indexeddb`
- `marked`, used for its lexer only (see below)

`@tiptap/y-tiptap` (the Y.js editor binding) carries a small patch, applied on install through `patchedDependencies` (`patches/`); see "Large documents" in [docs/verification.md](verification.md). The patch only fits 3.0.11, so `package.json` pins that version and Dependabot skips it; port the patch before upgrading.

`better-auth/client` is loaded lazily, only for sign-in and sign-out. The router, lazy loading and the command palette (native `<dialog>` + ARIA combobox/listbox) are written in-house; no UI library is used.

Two notable in-house parts:

- **Streaming Markdown** (`src/client/markdown/`)
  - `blockSplitter` splits streamed Markdown only where CommonMark also starts a new block. Fenced code, loose lists and setext headings stay together, so rendering block by block gives the same result as rendering the whole text
  - `renderMarkdown` builds DOM nodes straight from `marked`'s tokens. It never uses `innerHTML`, shows raw HTML as text and drops links with unsafe schemes, so no sanitizer is needed
  - `markdownStream` renders each completed block once and freezes it; only the open tail block is re-rendered on each frame
- **Shared carets** (`src/client/editor/sharedCarets.ts`): same wire format and look as Tiptap's CollaborationCaret, with two changes:
  - The local caret is published only after typing pauses (150 ms)
  - Changes to our own awareness (presence and caret state) never trigger a re-render

### Offline (PWA)

The manifest and icon live in `src/client/public/`. The service worker (`src/client/sw/sw.ts`) is a separate build entry; the build fills in its precache list and cache version (`vite.config.ts`) and fails if `sw.js` would import a shared chunk, so it loads as a classic script.

| Request                                                   | Strategy (`src/client/sw/strategy.ts`)                                                           |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `/assets/*` (hashed build output)                         | Precached at install, cache first                                                                |
| Page navigations                                          | Network first; offline, the cached app shell (`/` redirects to `/notes` online, the SPA offline) |
| `/api/me`, `/api/notes/:id/pages`, `/api/pages/:id` (GET) | Network first, keeping the last 200 response; a 401 or 403 deletes the API cache                 |
| Auth, search, AI, realtime, every write, other origins    | Not handled (straight to the network)                                                            |

On top of that:

- **Page content**: each opened page keeps a Y.js copy in IndexedDB (`y-indexeddb`, `zedi:page:<id>`). It reopens and accepts edits offline, and Y.js merges the edits when the WebSocket reconnects.
- **Creating pages**: always through a persistent outbox (`src/client/lib/outbox.ts`) with a client-generated UUID, online or not. `POST /api/notes/:noteId/pages` accepts the id and is idempotent (201 created, 200 retry, 409 if the id belongs to another note, 400 if malformed). The editor opens at once; a page the server does not know yet is shown as "unsynced", and its room connects once the page exists. The queue is sent at start-up, when the connection returns, and after each creation (a page created while a sync runs goes out in the same run). Refusals a retry cannot fix (400, 403, 404, 409, 410, 413, 422) leave the queue and are shown to the user; 401 (the session expired offline), 408, 425, 429, 5xx and network errors keep the page for the next sync.
- **Queries** run in TanStack Query's `offlineFirst` mode so the service worker can answer them; when search cannot reach the server, `⌘K` matches the titles and previews already on the device.
- **Session**: `/api/me` comes from the cache offline. If nothing is cached, the app says it cannot connect and offers a retry.
- **Sign-out** is disabled offline (it would discard unsynced edits). Once the server confirms the session has ended, it deletes the API cache, every local page copy and the queue of unsent pages; if the server refuses, the user stays signed in and is told so.

### Long content (`src/shared/import/splitDocument.ts`)

Spec for splitting web clips and PDF text into pages, based on the large-document measurements:

- **Unit**: text blocks (paragraphs, headings, list-item paragraphs, …); a block without text counts as one. Editing cost grows with this count.
- **Limit**: up to 1,000 blocks a document stays on one page. Above it the editor shows a warning (`src/client/editor/pageSize.ts`, recounted 1 s after edits pause).
- **Where to cut**: before the highest heading level the document uses; a section still over 800 blocks is cut again one heading level deeper. Consecutive sections of the same chapter are packed up to 800 blocks (never across a higher-level heading). Text without headings is cut into even pages. Top-level blocks are never broken up; a block larger than a page gets a page of its own.
- **Pages**: an index page (the original title) lists every part; parts are titled `Title (2/5): first heading`, start with a link back to the index and end with links to the previous and next part. Ids are generated on the client, the same as for offline creation.

## Implemented features

- Sign-in and sign-out with Google (or the test IdP outside production), plus a default note created on first sign-in (a Better Auth database hook)
- Page list from D1 (100 rows per request + virtual scrolling) and page creation
- Page titles can be changed from the editor while online. `PATCH /api/pages/:id` accepts `title` (1–200 characters after trimming), `pinned` (boolean), or both. Owners and editors can update pages. Search uses the new title. When you select a WikiLink suggestion in the same note, both the editor and Connections follow the page ID, even after a rename. For a suggestion in another note, the editor follows the page ID and Connections matches the link title within the current note. Links without a page ID resolve by title. Existing WikiLink text stays as written.
- `⌘K` full-text search across every note the user can access
- Collaborative editor: WikiLinks (`[[` suggestions come from full-text search), `/` commands, `#tags`, remote carets
- Note sharing (viewer / editor). The owner can set visibility to `private` (default, owner and members only), `unlisted` (any signed-in user with the note or page URL), or `public` (any signed-in user). Every scope requires sign-in and a verified second factor. Users who gain access through visibility alone have viewer permissions. Search returns pages only from notes the user owns or is a member of. Without access, both the API and new WebSocket connections return 404. Every 30 seconds, the room rechecks connected users' access in D1, closes connections that have lost access, and updates read-only permissions when roles change. Changes can take up to 30 seconds to take effect. Closing open WebSockets when a session ends, such as on sign-out, is tracked in [#1176](https://github.com/otomatty/zedi/issues/1176).
- Streaming AI output: three strategies for plain text and two for Markdown (`md-blocks` / `md-naive`)
- The "Write with AI" panel (right of the editor): Claude (official SDK `@anthropic-ai/sdk`, model `claude-sonnet-5-5`) answers questions and drafts a page using only the current page and the pages it connects to (outgoing links first, then backlinks, at most 5 pages and about 20,000 characters in total). Cited lines get numbers, and cited lines of the current page are highlighted with them. `POST /api/pages/:id/ai` replies over SSE (`text`, `cite`, `mark`, `done`, `error`). The API key is the secret `ANTHROPIC_API_KEY` (503 `ai_unavailable` when unset). Each user gets 30 requests a day, reset at 0:00 Japan time: a request is reserved with one statement in `ai_usage`, failures are given back, and requests the user stops still count. Viewers can ask too, but can only copy the draft. "Create as a page" creates the page and then writes the draft straight into its shared document.
- Offline use as a PWA: cached lists and visited pages, editing and creating pages offline, sync on reconnect
- A long-page warning in the editor and a splitter for long imported content (the import UI itself is not built)
- Second factor after Google: passkeys and an authenticator app, recovery codes, and the security page for managing them (changes need the second step within the last five minutes)

**Not yet built**: suggesting more pages that could be linked, web clipping, billing, the admin console, MCP and so on, deleting an account (it needs a plan for removing Durable Object storage and shared notes), checking the real Google round trip (by hand on staging), code syntax highlighting, i18n.

## Commands

```bash
bun install
cp .dev.vars.example .dev.vars   # local BETTER_AUTH_SECRET, ENVIRONMENT=development and test IdP values
bun run test          # unit tests (Node / happy-dom) + integration tests (workerd with D1 and DOs)
bun run typecheck     # client (hono/jsx/dom), worker (hono/jsx) and Node-run tests are checked separately
bun run build         # build the SPA into dist/client
bun run db:migrate    # apply migrations to the local D1
bun run dev:worker    # the app and the test IdP under wrangler dev (http://localhost:8787 for passkeys)
bun run smoke         # browser check from sign-in to sign-out on a fresh D1 (needs a build)
bun run bundle:report # bundle sizes -> results/bundle.json
# rebuild title_key written by migration 0006 with the app's normalization (#1220): run once
# on an environment that has pages from before 0006; check with --dry-run first, safe to rerun
node scripts/repairTitleKeys.mjs --remote --env production --dry-run
# clear the second factor of a user who lost every method (docs/secondFactorRecovery.md)
node scripts/resetSecondFactor.mjs --email user@example.com --remote --env production --dry-run
bun run measure       # seed 10,000 pages, measure the API and the browser -> results/measurements.json
# Large-document analysis at 4x CPU throttling -> results/large-documents.json
ONLY=largeDoc CPU_RATES=4 OUTPUT=results/large-documents.json bun run measure
# CPU profile while typing (build without minification first)
bunx vite build --minify false && node scripts/profileTyping.mjs
# Before/after the y-tiptap patch: build once with the patch reverted and once with it, and
# run each bundle in turn with its own OUTPUT (N = run number) so no run overwrites another.
# Then copy each run's `largeDocPatch` into `runs.orig` / `runs.patched` of
# results/y-tiptap-patch.json and recompute `medianP50` from them.
ONLY=largeDocPatch CPU_RATES=4 SEED_PAGES=10 OUTPUT=results/raw/patch-orig-N.json bun run measure
ONLY=largeDocPatch CPU_RATES=4 SEED_PAGES=10 OUTPUT=results/raw/patch-on-N.json bun run measure
```

`smoke` and `measure` use Playwright with Chromium; `CHROMIUM_PATH` can point at an existing Chromium. Each run starts from an empty local D1 (`.wrangler/runs/`).

For investigation, the editor URL accepts these switches:

- `?caret=tiptap`: Tiptap's caret sharing
- `?caret=0`: no caret sharing
- `?collab=0`: no Y.js
- `?cv=1`: `content-visibility`

## Tests

In CI (`.github/workflows/ci.yml`), `app-test` runs the type checks, unit and integration tests and the build, and `app-smoke` runs the browser smoke test.

| Kind                                          | Count     | Scope                                       |
| --------------------------------------------- | --------- | ------------------------------------------- |
| Unit (Vitest, Node / happy-dom)               | 348       | See below                                   |
| Integration (Vitest, workerd with D1 and DOs) | 105       | Migrations apply the same SQL as production |
| Browser (`bun run smoke`)                     | 22 checks | See below                                   |

Unit tests cover:

- The router (malformed percent-encoding does not stop it), data and virtualizer adapters, the SSE parser and per-frame appending
- Lazy page loading (an error with a retry when the import fails)
- The search planner, cursors, 100-parameter chunking and text extraction from Y.js
- Markdown
  - Block splitting: equivalence with a full render, and the same result even when streamed one character at a time
  - Renderer safety: raw HTML, `javascript:` links, `//host` and `/\host` links
  - Freezing completed blocks
- Caret publish scheduling
- Collaborative selection with the patched binding: the caret stays on the same characters after remote edits and after an editor change shares a transaction with a direct Yjs edit, undo/redo restore the caret, and typing within one undo step converts no selection
- Splitting long content (heading levels, packing, even cuts, lists kept whole, index and links) and the long-page count
- Offline: service-worker routing and network-first responses (failed cache writes, no-store, 401), the outbox (persistence, order, which refusals are permanent, overlapping flushes, pages added mid-flush, clearing), local search, the session's unavailable state, sign-out (device data cleared only after the server confirms), refreshed search results after a sync
- `hono/jsx/dom` components (Testing Library): the command palette, the search palette (starts empty when reopened), the list (a failed later page and its retry), the editor (viewers stay read-only with `?collab=0`)
- Test IdP: redirects limited to the callback on the same origin, PKCE, the password and domain checks, and expired, tampered or swapped codes and tokens
- Sign-in page: offers only the enabled providers, and shows errors with a retry when loading or starting fails
- Second factor: TOTP against the RFC 6238 test vectors and its ±1 step window, the otpauth URI, recovery codes (format, typing variants, hashes, the file's local date and contents), the encrypted secret (tampering, other keys, another purpose), offers of new recovery codes (another user or session, expiry, tampering, malformed payloads), the ten-minute limit for unverified sessions, the QR code, the API client's error handling, passkey prompt failures and hosts that cannot use passkeys, the five-minute window for adding a method, and the screen (choosing a passkey or the app, registering either with the recovery codes saved first, copying and downloading the codes, suggesting the other method, a passkey, the app's code, a recovery code, cancelled prompts, wrong codes, waiting after too many attempts, running out of time, sign-out). The low count threshold and the Shell banner (security link, hidden offline, on fetch failure and on the security page, count fetched on opening, leaving security and reconnecting, no fetch on focus).
- The security page: the list, checking again before changes (with a passkey or the app's code) and when the five minutes ran out meanwhile, removing after a confirmation and cancelling, the last method not offered and refused when the other went meanwhile, adding a passkey (a cancelled prompt keeps it open, a refused one closes it) or the app, the low recovery code warning, new recovery codes (copy and download, buttons hidden after switching, switched to only once saved, kept on screen when switching fails, an offer that ran out, leaving without switching), a session that ran out, loading again after a failure; the API client's management calls (DELETE, an empty 204, their refusals)
- `/api/me`: the second-factor answer, and the service worker drops cached data on 403 as on 401
- The admin's recovery SQL: the address check (spaces around it, case, malformed input), quoting an apostrophe, which tables in which order, and never deleting the account or notes
- Config: the deployable `wrangler.jsonc` never turns development mode on, production has no test IdP, and the test IdP has no public URL or route

Integration tests cover:

- The OAuth round trip against the test IdP (sign-in, repeat sign-in, sign-out), and a callback is accepted only once and only with the browser's state cookie
- Magic links and the dev outbox are gone, and only the test IdP's sign-in page is exposed
- Without the `TEST_IDP` binding (production), none of the test IdP's entry points open
- The admin's recovery: showing the account (used codes not counted); removing only that user's methods, codes, attempt count and sessions (an old session is refused once its cookie cache runs out, and cannot register a method in the gap even while the cache lasts); keeping the account, its Google link and notes; the next Google sign-in registering a new first method with new codes (the old ones refused); an address with an apostrophe
- Second factor: the gate on the API, Better Auth's account endpoints and the WebSocket; unverified sessions ending after ten minutes; registering an app (wrong code, restarting, no takeover once registered, the secret encrypted and the codes hashed); signing in again with the app's code, an already used code refused, a recovery code working once; the attempt limit per user, its window and its reset
- Passkeys (a software authenticator answering real WebAuthn options): registering the first one with its recovery codes, challenges answered for another challenge or origin, used once and expired; signing in again; another user's or an unknown passkey, a counter that went backwards, the attempt limit; adding the other method within five minutes and without new codes, refused with Google alone or later; two sessions registering the first method at once (the codes of the confirmed one kept, the other refused even if it already passed the check)
- Managing methods: the list; removing a passkey or the app (never the last one, never another user's, and of two sessions removing both at once only one succeeds), then adding the app again without new codes; new recovery codes (an offer changes nothing, confirming switches and confirming again changes nothing, codes without a batch dropped, another session's or user's or a changed offer refused, an offer confirmed after the five minutes within its own ten, a session that passed only Google refused); all refused before the second step and five minutes after it, and allowed again after checking again with the app's code
- Keyset listing and counts
- Japanese full-text search and short-term partial matching
- Hiding other users' notes (404), viewer and editor permissions
- Bulk seeding
- Creating a page under a client id exactly once (retry returns 200), and refusing a malformed id or one used in another note
- WebSocket authorization (401 without a session, 404 without access, the owner connects) and viewer updates being ignored
- DO-to-D1 projection, found afterwards by full-text search
- A `null` JSON body answering 400, not 500

Browser checks:

- Sign-in through the UI: the second factor is asked for first (the API answers 403), on 127.0.0.1 only the app is offered, the QR screen shows the recovery codes and accepts the first code only once they are saved, and signing in again asks for the app's code
- Passkeys on Chromium's virtual authenticator at `localhost`: registered first after saving the recovery codes, then used to sign in again
- The security page (from the sidebar): the only method cannot be removed; adding the app, then removing the passkey and switching to new recovery codes once they are saved; the next sign-in asks for the app's code
- Page creation and connecting to its DO
- Tags, WikiLinks and slash commands
- The other tab shows a remote caret
- Finding the projected text with full-text search in the palette
- Loading more rows during infinite scroll
- At 375px wide, the list and the editor get most of the screen width
- 404 for an unshared user, then a read-only view once shared
- AI streaming (plain text, and Markdown headings, lists, code, tables and quotes)
- The service worker takes control; offline, the list and a visited page reopen, sign-out is disabled
- Offline, a new page can be written, is listed as unsynced and is found by local search
- Back online, the page is created and its text is visible from a fresh browser with no local copy
- Sign-out, which also removes cached API data and local page copies
- No page errors

### Mutation tests

- `bun run test:mutation:changed` runs only changed implementations and the implementations of changed tests (pure renames and deletions are ignored). There is no full run; to try one file, use `bunx stryker run --mutate <file>`. Set `STRYKER_DIFF_BASE=main` to compare the branch with `main`.
- `bun run mutation:report:summary` generates a Markdown summary of the results.

Stryker uses the unit tests to evaluate mutants. The workerd integration tests cannot evaluate mutants in Stryker. The `INTEGRATION_ONLY` list in `scripts/mutation/targets.mjs` excludes files covered only by integration or browser smoke tests. The `TYPE_ONLY` list in the same file excludes type-only files, which leave no runtime code and cause Stryker to fail when it finds no tests that load them. The score is for review and does not fail the run.
