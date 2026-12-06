# Tasks

Status: all tasks merged.

The work from [frontend-refactor-plan.md](frontend-refactor-plan.md), split for agents following the `orchestrate` skill (`.claude/skills/orchestrate/`). Only the orchestrator edits this file.

Fields: **Owns** (the only paths the task may change), **Needs** (tasks that must be merged first), **Done when** (checks specific to this task, on top of the standard done criteria and the plan's "Rules for every task"). One reviewer agent reviews every branch in turn.

Every task also passes the screenshot check (plan, Phase 0): the orchestrator runs it on the branch before merge, and the implementer explains any intended difference in the handoff.

# Phase 0: screenshot baseline (done)

Frozen database `fe_shots`, 13 pages in light and dark mode, recorded from `e3244e1`, re-recorded after F1b with its intended changes (right-aligned amounts, the new 404 page). The script lives in the orchestrator's scratchpad.

# Phase 1: foundation (sequential)

| ID | Task | Owns | Needs | Done when |
|---|---|---|---|---|
| F1a ✅ | Tooling and Storybook (plan 1a, 1b): Tailwind v4 without Preflight, `globals.css` with the tokens in `@theme`, Prettier and ESLint Tailwind plugins, the narrow raw-element ban and `jsx-a11y` recommended, React Compiler and `react-hooks` compiler rules, `cn`; Storybook with the Vitest and a11y addons, the mock `ApiClient` decorator, `test:stories` in pre-commit and CI | root config (`package.json`, `next.config.ts`, `postcss.config.mjs`, `eslint.config.js`, `.prettierrc*`, `vitest.config.ts`, `.storybook/`, `.husky/`, `.github/`), `app/styles/`, `app/layout.tsx`, `app/components/ui/class-names.ts` | none | gates pass with both styling systems loaded; one sample story runs under `test:stories`; screenshots unchanged |
| F1b ✅ | UI kit, shared components, shell and routes (plan 1c, 1d): `primitives/` → `ui/` with native props, Tailwind and stories, the new `Badge`, the `Field` hint and `DataTable` scroll fixes; deprecated wrappers kept; the shared components in `app/components/` migrated with stories; the `(signed-in)` route group with layout, `loading.tsx`, metadata, `not-found.tsx`, the session `<Suspense>` and `React.cache`; feature directories moved under `app/(signed-in)/` | `app/components/` (including moving F1a's sample `button.stories.tsx` into `ui/` and dropping `primitives/**` from the kit files in `eslint.config.js`), `app/layout.tsx`, `app/error.tsx`, `app/not-found.tsx`, `app/(signed-in)/` (moves only, plus pages dropping `AppShell`), `app/page.tsx`, `tests/e2e/` (the 404 assertion only) | F1a | every kit and shared component has stories that pass `test:stories`; Playwright passes; screenshots differ only where explained |

# Phase 2: feature areas (parallel, 3 at once)

Each part: CSS Modules → utilities (delete the module and its `.d.ts`), deprecated wrappers → semantic HTML, a story per component with `play` functions for interactive ones, hooks modernised (no `useCallback`/`useMemo`, form actions, `useTransition`), always-present status regions.

| ID | Task | Owns | Needs | Done when |
|---|---|---|---|---|
| F2A ✅ | Cases | `app/(signed-in)/cases/**` | F1b | the story fixtures (`case-detail-data.ts`, `proposal-form-data.ts`) moved next to the components that use them; `CaseDetailSection` uses `getCaseDetail` from `server-api-client.ts`, the `cache`d read the page's `generateMetadata` already uses (the case is fetched once per request); `ConfidenceBadge` reviewed (now `ConfidenceLabel`, plain bold text); stories with `play` for `ApprovalControls`, `ProposalEditor`, `CustomerReplyForm`; case transactions fetched in parallel with the case |
| F2B ✅ | Overview and login | `app/(signed-in)/page.tsx`, `app/(signed-in)/overview/**`, `app/login/**` | F1b | `LoginForm` uses a form action; `DemoBatchControl` uses `useTransition`; `OverviewSection` uses the shared `getCurrentSession`; the login page exports `metadata` ("Sign in") |
| F2C ✅ | Evals, ledger and audit | `app/(signed-in)/evals/**`, `app/(signed-in)/ledger/**`, `app/(signed-in)/audit/**` | F1b | `EvalsSection` uses `settleCall` |

# Phase 3: cleanup (sequential)

| ID | Task | Owns | Needs | Done when |
|---|---|---|---|---|
| F3 ✅ | Delete the deprecated wrappers, `tokens.css`, `shared.module.css`, typed CSS Modules and Stylelint; full Tailwind import with Preflight; axe scans in the Playwright path; docs (root `CLAUDE.md`, `README.md`, `TESTING.md`, `docs/coding-style.md`, `docs/decisions.md`, the `frontend-review` skill) | anything | F2A, F2B, F2C | the plan's "Done when" list holds |
