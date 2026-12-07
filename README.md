> **Language:** English | [日本語](README.ja.md)

<p align="center">
  <img src="app/src/client/public/icon.svg" alt="Zedi Logo" width="120" height="120" />
</p>

<h1 align="center">Zedi</h1>

<p align="center">
  <strong>Zero-Friction Knowledge Network</strong><br />
  An AI-native knowledge app that expands your thinking like the universe
</p>

<p align="center">
  <a href="#features">Features</a> •
  <a href="#demo">Demo</a> •
  <a href="#getting-started">Getting Started</a> •
  <a href="#tech-stack">Tech Stack</a> •
  <a href="#roadmap">Roadmap</a> •
  <a href="#contributing">Contributing</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/status-alpha-orange" alt="Status: Alpha" />
  <img src="https://img.shields.io/badge/license-BSL%201.1-blue" alt="License: BSL 1.1" />
  <img src="https://img.shields.io/badge/PRs-welcome-brightgreen" alt="PRs Welcome" />
</p>

---

## 🌟 Overview

**Zedi** is a knowledge app that frees you from the stress of writing and the obligation to organize.

Traditional note apps force you to classify information into folders and create links by hand. Zedi uses AI scaffolding and a WikiLink network so your thinking can grow naturally.

### 💡 Design Principles

- **Speed & Flow** — Zero startup delay, no manual save. Write at the speed of thought
- **Context over Folder** — No folders. Organize naturally through time and links
- **Atomic & Constraint** — One idea per page. Connect small pieces
- **Scaffolding by AI** — AI automatically builds scaffolding for your knowledge
- **Dormant Seeds** — Unorganized notes are allowed as seeds waiting to sprout

---

## ✨ Features

> **Note:** Zedi is being built on a single Cloudflare Worker in `app/`. Some of the features below are not rebuilt yet; [app/README.md](app/README.md) lists what is implemented and what is not.

### 📅 Date Grid

Pages grouped by date in a grid view. See at a glance when you wrote what.

### 🔗 WikiLinks

Link pages with `[[Page Title]]` syntax. Autocomplete helps you reach existing pages quickly.

### 🤖 AI Wiki Generator

Select a keyword and let AI generate an explanation with related topic links inserted automatically. Your knowledge network grows on its own.

### 🌐 Web Clipper

Enter a URL to extract the page body automatically. Link keywords at your own pace later.

### 🔍 Global Search

Press `Cmd+K` / `Ctrl+K` for full-text search. Find pages containing your keywords instantly.

### 🔀 Linked Pages

Related pages appear at the bottom of each page:

- **Outgoing Links** — Pages this page links to
- **Backlinks** — Pages that link here
- **2-hop Links** — Follow links from linked pages

### ⌨️ Keyboard Shortcuts

- `Cmd/Ctrl + K` — Global search
- `Cmd/Ctrl + N` — Create new page
- `Cmd/Ctrl + H` — Go home
- `Cmd/Ctrl + /` — Shortcut list

### 📝 Markdown Editor

Tiptap-based rich editor with seamless Markdown shortcuts:

- `# ` → Heading
- `- ` → Bullet list
- `> ` → Blockquote
- `**text**` → Bold
- `` ` `` → Code block

---

## 🎬 Demo

> 🚧 **Coming Soon** — Screenshots and demo video are in preparation

<!--
Demo screenshots: place assets under app/src/client/public/ when available. Specs are expressed by code (names and types) and tests; optional local docs/ is gitignored — see AGENTS.md.
-->

---

## 🚀 Getting Started

### Prerequisites

- [Bun](https://bun.sh/) v1.0 or later (required)
- [Node.js](https://nodejs.org/) v24 or later (optional; used by CI and some scripts — see `.nvmrc` / `engines.node`)

### Quick Start

```bash
# Clone the repository
git clone https://github.com/otomatty/zedi.git
cd zedi

# First-time setup (root and app/ dependencies, hooks, app/.dev.vars, build verify, agent mirrors)
bun run init

# Start the app (the Worker and the test IdP under wrangler dev)
cd app
bun run db:migrate   # first run only: apply migrations to the local D1
bun run build        # the Worker serves the built SPA
bun run dev:worker
```

Open http://localhost:8787 in your browser. The root holds only lint, format, docs and repository tooling; the app lives in `app/` and has its own `bun.lock`.

### Environment Variables

The app's local settings live in `app/.dev.vars` (copied from `app/.dev.vars.example` by `bun run init`). See [app/README.md](app/README.md).

---

## 🛠 Tech Stack

| Category          | Technology                                                                                   |
| ----------------- | -------------------------------------------------------------------------------------------- |
| **Frontend**      | `hono/jsx/dom` + TypeScript / in-house router / Vite / Bun                                   |
| **Editor**        | Tiptap 3 (ProseMirror) core + Y.js collaboration                                             |
| **Data (client)** | TanStack Query core + TanStack Virtual core / IndexedDB (`y-indexeddb`) / PWA service worker |
| **Auth**          | [Better Auth](https://better-auth.com/) (Google sign-in + passkey / TOTP second factor)      |
| **Backend**       | `app/` — one Cloudflare Worker: Hono + Better Auth + D1 (Drizzle) + Durable Objects (Y.js)   |
| **Database**      | D1 (migrations: `app/migrations/`) / IndexedDB (local browser)                               |
| **Deploy**        | Manual GitHub Actions workflow for the `app/` Worker (`staging` / `production`)              |
| **CI/CD**         | GitHub Actions (lint / typecheck / test / smoke / mutation)                                  |
| **Testing**       | Vitest (unit and workerd integration) / Playwright (browser smoke test) / Stryker (mutation) |
| **Tooling**       | Oxlint / Oxfmt / Husky + lint-staged / commitlint                                            |

---

## 🗺 Roadmap

### ✅ Completed (in `app/`)

- [x] Google sign-in with a passkey / authenticator-app second factor
- [x] Page list and creation (D1, virtual scrolling)
- [x] Collaborative editor with WikiLinks, `/` commands and `#tags`
- [x] Global search (`Cmd+K`, full-text)
- [x] Note sharing (viewer / editor, visibility)
- [x] Offline use as a PWA

See Issues / Discussions for roadmap details.

---

## 🧪 Testing

```bash
cd app
bun run test        # unit tests + workerd integration tests
bun run typecheck
bun run smoke       # browser smoke test (build first)

# Mutation testing for app/ (full scope and changed files)
bun run test:mutation
bun run test:mutation:changed
```

Quality metrics, testing policy (TDD / mutation), and how to write specifications: [AGENTS.md](AGENTS.md).

---

## 📁 Project Structure

Zedi runs on a single Cloudflare Worker in `app/` (hono/jsx/dom, Hono, Better Auth, D1, Durable Objects). The earlier React app (`src/`, `admin/`, `packages/`, `e2e/`) and its backend have been deleted; the code is readable at commit `d523a97`. See [app/README.md](app/README.md).

```
app/                     # The app (one Worker; own bun.lock)
├── src/client/          # hono/jsx/dom client (pages / ui / editor / lib / sw)
├── src/worker/          # Hono API, Durable Objects, auth, D1 schema
├── src/shared/          # Code shared by client and worker
├── src/testIdp/         # Test IdP Worker standing in for Google
├── scripts/             # smoke / measure / mutation scripts
├── migrations/          # D1 migrations (SQL)
└── docs/                # Verification and operations notes
scripts/                 # Root scripts (init, doc-pair check, agent mirrors)
.agents/                 # Agent skills and sub-agents (canonical)
.github/workflows/       # GitHub Actions (lint / typecheck / test / smoke / mutation / deploy)
```

---

## 🤝 Contributing

Contributions are welcome!

1. Fork this repository
2. Create a feature branch from `main` (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'feat: add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request against `main`

See [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md) (branch, PR, and merge policy).

---

## 📄 License

This project is released under the **Business Source License 1.1 (BSL 1.1)** (source-available). Commercial competing services are restricted; personal use, internal use, modification, and redistribution are allowed. It automatically converts to [Mozilla Public License 2.0 (MPL 2.0)](https://www.mozilla.org/en-US/MPL/2.0/) **four years** after first publication. See [LICENSE](LICENSE).

---

## 🙏 Acknowledgments

- [Tiptap](https://tiptap.dev/) — Editor framework (ProseMirror)
- [Y.js](https://yjs.dev/) / [PartyServer](https://github.com/cloudflare/partykit) — Real-time collaboration
- [Better Auth](https://better-auth.com/) — Authentication (OAuth / session cookies)
- [Hono](https://hono.dev/) — API framework (on Cloudflare Workers)
- [Drizzle ORM](https://orm.drizzle.team/) — TypeScript ORM
- [Cloudflare](https://www.cloudflare.com/) — Hosting

---

<p align="center">
  Made with ❤️ by Saedgewell
</p>
