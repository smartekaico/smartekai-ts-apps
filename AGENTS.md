# AGENTS.md

What's true about **this repo**. How to work a task is in the `lean-build` skill; don't restate it here.

`ln -sf AGENTS.md CLAUDE.md`

## Commands

Standard scripts are in the root `package.json` (`dev:cars` / `dev:legal` /
`dev:medical` run one app).

```
test:       none — no test suite exists in this repo yet
gate:       ./scripts/gate.sh
lint:fix:   npm run lint:fix   (lint itself only reports; it never rewrites files)
```

Shared packages are **JIT**: `packages/*` have no build step — their `exports`
point at `src/*.ts` and each app's bundler (Vite / Next `transpilePackages`)
compiles them. A new package export must be a `src` path, and a legal-os import
of a new package also needs adding to `transpilePackages` in `next.config.js`.
Scripts run with `tsx`, which reads the same `.ts` sources.

Styling is Tailwind v4 (CSS-first: theme lives in each app's `src/styles.css`,
no `tailwind.config.js`; Vite apps use `@tailwindcss/vite`). Shared packages sit
outside the app, so each app's `styles.css` lists them with `@source` — an app
that starts using another styled package (`ui`, `marketing`) needs a line there.

Per-app extras: `apps/legal-os` also has `db:push` / `db:studio` (Drizzle) and
`security:report` (Trivy scan). `packages/db` has `db:generate` / `db:push`.
`apps/cars-4by4-builder` has `db:seed`, `parts:links` / `links:check`
(affiliate URLs from a CSV — `scripts/parts-links.template.csv`), `stock:generate`
and `gallery:render` (both spend Gemini credits and write production storage,
so they need the user's go-ahead).

## New app

`npx turbo gen saas-app` (or `npx turbo gen saas-app --args <name> "<Title>" <port>`)
creates `apps/<name>`: TanStack Start + Nitro, the shared `ui`/`marketing`/
`typescript-config` packages, Tailwind v4 with `@source` lines, a landing page
driven by `src/site.ts`, a placeholder `/app` route, and a Dokploy `Dockerfile`.
It also adds a root `dev:<name>` script, installs, and generates the route tree.
Template: `turbo/generators/templates/saas-app/` (files end in `.hbs`; the
generator strips it). Auth is not in the template yet — it needs a per-app
database schema (see how `cars-4by4-builder` wires `@smartekai/auth/factory`).

## Never touch

`apps/*/.next/`, `apps/*/dist/` · lockfiles (edit `package.json`, run
`npm install`) · applied Drizzle migrations · `.agents/skills/` · CI config
(none exists yet).

## Invariants

Rules an agent can't infer from the file it's editing.

- Every query filters by `organizationId`; knowledge-base/RAG queries also
  filter by `productId` — the multi-tenant isolation boundary.
- New code: DB access stays inside `packages/db`. Third-party APIs (Deepgram, Gemini,
  CRW) stay behind their package's thin client (`@smartekai/ai`,
  `@smartekai/crw`) — apps never call a provider SDK directly.
- Types are generated from `packages/db`'s Drizzle schema. Never hand-write a
  row type.
- Auth is Better Auth (`@smartekai/auth`) against Neon Postgres — not Neon's
  own Auth product. Only `cars-4by4-builder` uses `@smartekai/auth`/`db` today;
  `legal-os` still has its own copies in `src/lib/` and `src/db/` (pending its
  paused migration) and `medical-os` has no auth yet. `@smartekai/billing` is
  not imported by any app yet.
- Parameterized queries only — Drizzle handles this; never drop to raw
  string-interpolated SQL.
- Branch naming: `feat/{scope}`, `fix/{scope}`, `chore/{scope}`,
  `docs/{scope}`. Never commit to `main` directly.

## Ask first (repo-specific)

Beyond the skill's defaults:

- Merging a branch into `main`, or pushing — `origin` is the **public** GitHub
  repo `smartekaico/smartekai-ts-apps`, so a push publishes
- Scope expansion beyond the active plan in `.agents/plans/active.md`

## This repo

- **Apps** (Turborepo + npm workspaces, React 19): `apps/medical-os` runs on
  TanStack Start (Vite + Nitro) and `apps/cars-4by4-builder` on TanStack Start
  built for **Cloudflare Workers** (Vite + `@cloudflare/vite-plugin` + wrangler —
  no Nitro, no Dockerfile);
  `apps/legal-os` is still Next.js 16 — a migration to TanStack Start is
  designed in `.agents/legal/specs/` but **paused**; don't start it unasked.
- **Shared packages** (`packages/*`): `db` (Neon Postgres + Drizzle, separate
  legal/medical databases; cars has its own via `@smartekai/db/cars`), `auth` (Better Auth, org plugin, multi-tenant),
  `billing` (FIFO credit ledger), `ai` (Deepgram transcription + Gemini
  SOAP/RAG), `crw` (Firecrawl-compatible search/scrape client), `marketing`
  (shared landing sections, framework-neutral — plain `<a>` tags, not
  `next/link`), `ui` (shadcn/Radix primitives), `emails` (React Email
  templates), `storage` (S3-compatible Neon Object Storage client), `typescript-config`
  (shared tsconfig bases: `library`/`react-library` for JIT packages (type-check only),
  `vite` and `nextjs` for apps — every workspace `tsconfig.json` extends one;
  there is no root tsconfig).
- **Env files:** secrets live in the monorepo-root `.env.local` (gitignored).
  `apps/cars-4by4-builder/.env.local` (also gitignored) holds cars-only
  overrides and wins over the root file — locally it must set
  `BETTER_AUTH_URL=http://localhost:3002`, since the root value points at
  legal-os. Shell/Dokploy vars win over both. Cars runtime env (`.dev.vars`,
  production vars/secrets): see `apps/cars-4by4-builder/CLAUDE.md`.
- **No test suite, no CI.** `scripts/gate.sh` runs typecheck/lint/build plus a
  secret scan and a forbidden-paths check; there's no test step to run yet and
  no CI wiring to call it automatically. Validation is otherwise manual: the
  gate, plus a real click-through of the changed flow.
- **Deployment:** `apps/cars-4by4-builder` goes to Cloudflare Workers (details
  in `apps/cars-4by4-builder/CLAUDE.md`). Everything else (legal-os, medical-os) stays on Dokploy on a self-managed
  VPS: one Dokploy application per
  app, built via `turbo prune <app> --docker` + a per-app `Dockerfile`.
- **Plans, specs, and SOPs live under `.agents/<app>/`**, not `docs/` — one
  folder per app (`.agents/medical/`, `.agents/legal/`), plus
  `.agents/monorepo/` for cross-cutting work that spans apps or touches shared
  `packages/*`. Each has `plans/`, `specs/`, and `sops/`: `plans/active.md` is
  that app's current work state, other `plans/`/`specs/` files are
  point-in-time design docs and implementation plans kept for history, and
  `sops/` holds standing reference material (e.g. platform docs a user pastes
  in) relevant to that app.
- **Logs** (`.agents/logs/*.md`): one file per notable decision, root cause,
  or troubleshooting session.
