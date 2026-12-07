> **Language:** English | [日本語](CONTRIBUTING.ja.md)

# Contributing to Zedi

Thank you for your interest in contributing to Zedi!

This guide explains how to contribute to the project.

## 📋 Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Getting Started](#getting-started)
- [Development Workflow](#development-workflow)
- [Pull Request Process](#pull-request-process)
- [Coding Standards](#coding-standards)
- [Commit Message Guidelines](#commit-message-guidelines)
- [Reporting Bugs](#reporting-bugs)
- [Suggesting Features](#suggesting-features)
- [Questions?](#questions)

---

## Code of Conduct

We expect all participants to treat each other with respect and maintain an inclusive environment. Harassment and discriminatory behavior are not tolerated.

---

## Getting Started

### 1. Fork the repository

Fork this repository on GitHub.

### 2. Clone locally

```bash
git clone https://github.com/<your-username>/zedi.git
cd zedi
```

### 3. Setup

```bash
# Recommended
bun run init

# Or manually
bun install
(cd app && bun install)
bun run setup:agent-mirrors
```

Re-run without lint/build (mirrors or deps only):

```bash
SKIP_BUILD=1 bun run init
# or: bun run init --skip-build
```

#### Agent skills migration (existing clones)

If you cloned before `.agents/` became canonical, you may still have **real directories** at `.claude/skills/` or `.cursor/skills/` instead of junctions/symlinks. `bun run init` / `bun run setup:agent-mirrors` stops with migration instructions until you remove them:

```bash
git pull
rm -rf .claude/skills .claude/agents .cursor/skills .cursor/agents
bun run setup:agent-mirrors
```

Canonical skills live in `.agents/` (tracked in git). `.claude/` remains local-only for Claude Code settings; only the mirror subpaths above are regenerated.

### 4. Configure upstream

```bash
git remote add upstream https://github.com/otomatty/zedi.git
```

### 5. Start the app

```bash
cd app
cp .dev.vars.example .dev.vars   # skip if `bun run init` already created it
bun run db:migrate
bun run build
bun run dev:worker               # http://localhost:8787
```

---

## Development Workflow

### Branch naming

| Type          | Format                                                                                                 | Example                 |
| ------------- | ------------------------------------------------------------------------------------------------------ | ----------------------- |
| Feature       | `feature/description`                                                                                  | `feature/add-backlinks` |
| Bug Fix       | `fix/description`                                                                                      | `fix/search-crash`      |
| Refactor      | `refactor/description`                                                                                 | `refactor/editor-hooks` |
| Documentation | `chore/description` or `documentation/description` (avoid `docs/` — easily confused with folder names) | `chore/update-readme`   |

### Development flow

> 📖 **Branches, PRs, and merge policy**: See root [AGENTS.md](./AGENTS.md).

1. **Sync latest from `main`**

   ```bash
   git fetch origin
   git checkout main
   git pull origin main
   ```

2. **Create a feature branch**

   ```bash
   git checkout -b feature/your-feature
   ```

3. **Implement changes**
   - Write code
   - Add tests
   - Update documentation (English canonical + Japanese `.ja.md` pair when applicable — see [AGENTS.md](./AGENTS.md) § Public entry docs)

4. **Run tests and quality checks**

   ```bash
   # App: types, unit and workerd integration tests, build
   (cd app && bun run typecheck && bun run test && bun run build)

   # App: browser smoke test (needs the build above)
   (cd app && bun run smoke)

   # Lint
   bun run lint

   # Format
   bun run format

   # Format check (same as CI)
   bun run format:check
   ```

   > **Smoke test policy (issue #1036):** never use `page.waitForTimeout()` in Playwright scripts.
   > Wait on state instead — `expect(...).toBeVisible()`, `waitForURL`, `waitForRequest` /
   > `waitForResponse`. Fixed sleeps are the primary source of flaky browser runs.
   > （Playwright での `page.waitForTimeout()` は新規使用禁止。状態ベースの待機を使うこと。）

   > **Note:** [husky](https://typicode.github.io/husky/) + [lint-staged](https://github.com/lint-staged/lint-staged) run lint and format on commit.
   > Commit messages must follow [Conventional Commits](https://www.conventionalcommits.org/) ([commitlint](https://commitlint.js.org/) validates them).

5. **Commit and push**

   ```bash
   git add .
   git commit -m "feat: add backlinks feature"
   git push origin feature/your-feature
   ```

6. **Open a Pull Request**
   - Base branch: `main`
   - CI runs automatically — ensure all checks pass

---

## Pull Request Process

### Before opening a PR

- [ ] All tests pass
- [ ] No lint errors
- [ ] Link related Issues if any
- [ ] Update documentation when needed (EN canonical + JA pair if applicable)

### PR template

```markdown
## Summary

Brief description of changes

## Changes

- Change 1
- Change 2

## How to test

Steps to verify this change

## Screenshots (if UI changes)

## Related Issue

Closes #123
```

### Review process

1. Maintainers review your PR after you open it
2. Address feedback as needed
3. Merge after approval

---

## Coding Standards

### TypeScript

- Use explicit types
- Avoid `any`
- Specify return types on functions

```typescript
// ✅ Good
function getPage(id: string): Page | undefined {
  return pages.find((p) => p.id === id);
}

// ❌ Bad
function getPage(id) {
  return pages.find((p) => p.id === id);
}
```

### Components

- The client uses `hono/jsx/dom` function components (no React)
- Extract logic into `use*` hooks or `lib/` modules
- Explicit prop types

```typescript
// ✅ Good
export interface PageCardProps {
  href: string;
  title: string;
}

export function PageCard({ href, title }: PageCardProps): JSX.Element {
  return <a href={href}>{title}</a>;
}
```

### File layout

```
app/src/
├── client/
│   ├── ui/        # Shared components (PascalCase.tsx + tests alongside)
│   ├── pages/     # One *Page.tsx per route
│   ├── editor/
│   └── lib/       # Non-component logic
├── worker/        # Hono API, Durable Objects, auth, D1
└── shared/        # Code shared by client and worker
```

### Styling

- Plain CSS; design tokens live in `app/src/client/styles.css`
- Reuse the components in `app/src/client/ui/`
- Keep custom styles minimal

---

## Commit Message Guidelines

We follow [Conventional Commits](https://www.conventionalcommits.org/).

### Format

```
<type>(<scope>): <description>

[optional body]

[optional footer]
```

### Type

| Type       | Description                              |
| ---------- | ---------------------------------------- |
| `feat`     | New feature                              |
| `fix`      | Bug fix                                  |
| `docs`     | Documentation only                       |
| `style`    | Formatting, no code meaning change       |
| `refactor` | Code change that is not a fix or feature |
| `perf`     | Performance improvement                  |
| `test`     | Add or update tests                      |
| `chore`    | Build process or tooling                 |

### Examples

```bash
feat(editor): add WikiLink autocomplete
fix(search): resolve crash on empty query
docs(readme): update installation instructions
refactor(hooks): simplify usePageQueries
```

---

## Reporting Bugs

Open an Issue when you find a bug.

### Include in the Issue

1. **Summary** — What is wrong
2. **Steps to reproduce**
3. **Expected behavior**
4. **Actual behavior**
5. **Environment**
   - OS and version
   - Browser and version
   - Zedi version
6. **Screenshots** — If possible

### Template

```markdown
## Bug summary

Clicking a search result does not open the page

## Steps to reproduce

1. Open search with Cmd+K
2. Type "test"
3. Click a result

## Expected behavior

The clicked page opens

## Actual behavior

Nothing happens

## Environment

- OS: macOS Sonoma 14.2
- Browser: Chrome 120
- Zedi: v0.1.0

## Screenshots

[Paste screenshot here]
```

---

## Suggesting Features

Open an Issue for feature ideas.

### Include in the proposal

1. **Summary** — What you want to add
2. **Motivation** — Why it is needed
3. **Details** — Detailed description
4. **Alternatives** — Other approaches considered

---

## Questions?

Open an Issue or ask in Discussions.

---

Thank you for contributing to Zedi! 🎉
