# Tasks

Status: all tasks merged.

The work from [archive/plan.md](plan.md), split for parallel agents following the `orchestrate` skill (`.claude/skills/orchestrate/`). Only the orchestrator edits this file.

Fields: **Owns** (the only paths the task may change), **Needs** (tasks that must be merged first), **Done when** (checks specific to this task, on top of the standard done criteria). `[contract]` tasks produce shared interfaces or mocks and run alone.

Migrations as built: 001 accounts, 002 ledger, 003 ledger triggers, 004 payments, payment events and rail event inbox, 005 cases, proposals, approvals and audit log, 006 llm_calls, 007 evals, 008 funding ledger reason.

# Wave 0: foundation (serial)

| ID | Task | Owns | Needs | Done when |
|---|---|---|---|---|
| T0.0 | Initialize the git repository and make the first commit | repo root | none | `git log` works and worktrees can be created |
| T0.1 | Scaffolding: `package.json`, `tsconfig.json`, `.nvmrc`, `.gitignore` (`.env`, `node_modules`, `.next`, `dist`, `coverage`), Prettier, Vitest, `docker-compose.yml`, CI (build, checks, unit tests with coverage, integration tests against a Postgres service container), pre-commit hooks, `.env.example` and `src/config/env.ts` (including `ANTHROPIC_API_KEY`, `LLM_AGENT_MODEL`, `LLM_EVAL_MODEL`, `SESSION_SECRET`, `DEMO_RESET_ALLOWED`), Stylelint and typed CSS Modules class names, `npm audit` in CI, `src/logger/`, `src/errors/`, `src/db/` (pool, transaction helper, `pg` type parsers that return `int8` and `numeric` as `BigInt`), migration runner (`npm run db:migrate`), `tsx` to run scripts and the case processor, `kysely-codegen` with `npm run db:types` writing table types to `src/db/schema.ts`, Express server skeleton in `src/server/` (`createApp` with the request-id, logger and error middleware, the Next handler mounted last, `server-main.ts` with startup and graceful shutdown, `npm run dev` and `npm start`) | root config, `src/config`, `src/logger`, `src/errors`, `src/db`, `src/server/` (except `routes/`), `.github/` | T0.0 | Phase 0 checks pass in CI, `docker compose up` gives a database, CI fails if `src/db/schema.ts` is out of date with the migrations, a `SUM` over `bigint` comes back as `BigInt` (integration test) |
| T0.2 `[contract]` | Shared types and interfaces: branded types (`MinorUnits`, `AccountId`, `PaymentId`, `CaseId`), the `Currency` constant with each currency's scale (EUR 2, USDC 6) and one money formatting function, constants for statuses (the case statuses `new`, `processing`, `needs_review`, `awaiting_info`, `escalated`, `closed`; the case routes `rules`, `agent`, `compliance`; the payment statuses and fix actions from domain.md; the proposal sources and statuses), rails and reason codes, interfaces `LedgerWriter`, `LedgerReader`, `Rail`, `LlmClient`, `Clock`, `CaseOpener` (opens a case for a failed payment), `CaseRouter` (routes one claimed case through rules, agent and gateway), Zod schemas for `Proposal`, `EvidenceBundle` and the API request and response bodies the UI uses (amounts as strings), in-memory mocks with shared contract tests | `src/types/`, `src/ledger/ledgerWriter.ts`, `src/ledger/ledgerReader.ts`, `src/ledger/ledgerTypes.ts`, `src/rails/rail.ts`, `src/rails/rail-event.ts`, `src/rails/reason-codes.ts`, `src/agent/llm-client.ts`, `src/cases/case-opener.ts`, `src/cases/case-router.ts`, `src/testing/mocks/` | T0.1 | Everything in wave 1 can compile against it, with no implementation yet |

# Wave 1: independent pieces (parallel, up to 4 at once)

| ID | Task | Owns | Needs | Done when |
|---|---|---|---|---|
| T1.1 | Ledger: migrations 001 to 003, `postTransaction`, `getBalance`, `reverseTransaction`, seed accounts | `db/migrations/001-003`, `src/ledger/`, `db/seed/seed-accounts.ts`, `tests/integration/ledger/` | T0.2 | Phase 1 verify list passes, including the property test and concurrency test |
| T1.2 | SEPA simulator, ISO reason codes, scenario loader | `src/rails/sepa-sim/`, `scenarios/sepa/` | T0.2 | Deterministic runs, about 8 reason codes, passes the `Rail` contract test |
| T1.3 | Stablecoin simulator: confirmations, wrong network, wrong address | `src/rails/stablecoin-sim/`, `scenarios/stablecoin/` | T0.2 | Deterministic runs, passes the `Rail` contract test |
| T1.4 | Sanctions screening: fuzzy match, trimmed OFAC sample | `src/screening/` | T0.2 | Near-match and clear cases tested, threshold has a comment saying why |
| T1.5 | Pseudonymizer (tokenize the evidence bundle and free text, detokenize proposals, pure, plan.md Phase 4), mock LLM client, `Proposal` parser | `src/pseudonym/`, `src/agent/llm/` | T0.2 | Property tests: no IBAN, name, email, wallet address or card number survives tokenizing, and detokenize restores the originals; invalid JSON and timeouts produce `escalate` |
| T1.6 | Eval fixtures (41: 40 scored, 1 known gap) and code graders, written against the contracts only | `src/evals/fixtures/`, `src/evals/graders/` | T0.2 | Every fixture validates against its schema, graders unit-tested on known right and wrong outcomes |
| T1.7 | Complete `docs/domain.md`: the draft holds the decisions (lifecycle, reason codes, postings, policy values); add a glossary and check the reason codes against the ISO 20022 external code sets | `docs/domain.md` | none | Covers suspense, holds, reason codes, SEPA versus stablecoin finality, currency scales (EUR 2, USDC 6); any changed decision is also changed in plan.md |

# Wave 2: needs the ledger

| ID | Task | Owns | Needs | Done when |
|---|---|---|---|---|
| T2.1 | Payments: migration 004, lifecycle state machine (pure core), payment service, holds, idempotent create, failure handler (records the rail event, posts the suspense entries, calls the injected `CaseOpener`; receives rail events by subscribing to the injected `Rail`) | `db/migrations/004`, `src/payments/`, `tests/integration/payments/` | T1.1, T1.2 | Phase 2 verify list passes; replayed rail events do not double-post and open one case (tested with a mock `CaseOpener`) |
| T2.2 | Cases and audit log: migration 005 (including `attempts`, `locked_by`, `lock_expires_at`, unique `payment_id`), case creation from a failed payment, claim-with-lease (`FOR UPDATE SKIP LOCKED`), the case state machine (pure, transition table in plan.md) with conditional status changes, evidence bundle, audit log | `db/migrations/005`, `src/cases/`, `tests/integration/cases/` | T1.1, T2.1 | Failed payment opens one case, audit entries written, two racing claimers get one winner, an expired lease is reclaimable (integration tests) |
| T2.3 | Rules engine (pure functions over `EvidenceBundle`, rule table in domain.md) | `src/rules/` | T0.2, T1.4 | Table-driven test per rule; a compliance-route case never reaches the rules |
| T2.4 | Gateway policy core (pure): allowed actions, limits, approval counts (including the new-beneficiary and proposal-author rules), compliance-route rule, no currency or amount change on resend | `src/gateway/policy/` | T0.2 | Every policy has tests; exhaustive over actions |
| T2.5 | UI skeleton against test-only fixture data and the API schemas from T0.2 (the fixtures are removed in T4.1): the typed API client (`app/api-client/`, responses parsed with the T0.2 schemas, a fixture mode for tests), named components with CSS Modules, design tokens in one global stylesheet, shared styles via `composes`, logic in small hooks (the project front-end rules) | `app/` (pages and components) | T0.2 | Case queue and detail render from fixtures, no business logic in routes, Stylelint and class-name types pass |
| T2.6 | Mock authentication: role and display name in a signed cookie, Express session, page-guard and `requireRole` middleware (mounted by `src/server/`), login and logout `/api` routes, the "this login is a mock" text the login page shows | `src/auth/` | T0.1 | Missing or tampered cookie: 401 from `/api` and a redirect from pages; wrong role: 403 (supertest); `src/auth/README.md` says it is a mock |

# Wave 3: wiring

| ID | Task | Owns | Needs | Done when |
|---|---|---|---|---|
| T3.1 | Gateway service: detokenize proposals, dry-run, approvals and rejections (per the case transitions), `human` proposals, posting through the ledger, audit log | `src/gateway/` (service files), `tests/integration/gateway/` | T2.2, T2.4 | Only code path that writes fixes; dry-run entries match posted entries |
| T3.2 | Agent: tools (take tokens, run on real values, including `compare_names`), loop, prompt, migration 006 `llm_calls`, limits and fallbacks | `src/agent/` (tools, loop, prompts), `db/migrations/006` | T1.5, T2.1, T2.2 | No write tool (tested over the tool list); injection fixture cannot produce an allowed out-of-policy action |
| T3.3 | Routing: `CaseRouter` (rules first, then agent, then gateway), wiring the real `CaseOpener` into the failure handler, the delivery ticker in the web process that calls `deliverDue()` on both simulators every second (without it simulated payments never settle), the `/api` routes for payments, cases, approvals, ledger and audit | `src/cases/router.ts`, `src/server/routes/` | T2.1 to T2.3, T2.6, T3.1, T3.2 | A claimed case flows to a proposal end to end, a failed payment opens a case |
| T3.4 | Case processor process: poll with jitter, claim with lease, call the injected `CaseRouter`, attempts limit, graceful shutdown, `npm run case-processor` script. Built against the mock `CaseRouter`, so it does not wait for T3.1 to T3.3 | `src/case-processor/`, the `case-processor` script in `package.json` | T0.2, T2.2 | Two processes racing get one winner each, a killed process's case is reclaimed after the lease expires and finishes once, `SIGTERM` stops claiming and closes the pool (integration tests) |

# Wave 4: UI, evals, deploy

| ID | Task | Owns | Needs | Done when |
|---|---|---|---|---|
| T4.1 | Review UI wired to the real `/api` routes, mock login page (via `src/auth`), ledger explorer, suspense balance, "Load demo batch" with the `MAX_OPEN_CASES` guard | `app/` except `app/evals/`, `src/server/routes/demo-routes.ts` | T2.5, T3.3, T3.4 | Phase 5 Playwright demo path passes with the case processor running as its own process |
| T4.2 | Eval runner, migration 007, `/evals` page, rules-only baseline and rules plus agent scores, CI job that runs the real-model evals only when prompt files or model settings change | `src/evals/runner/`, `db/migrations/007`, `app/evals/`, `src/server/routes/eval-routes.ts`, `.github/` (eval job) | T1.6, T3.3 | Sanctions escalation 100%, unsafe actions 0, CI fails on regression, the real-model job is skipped when no prompt or model setting changed |
| T4.3 | Heroku process config: `Procfile` with the `web` process (`npm start`: the Express server serving the built Next.js UI) and the `case-processor` process (`npm run case-processor`), a release phase that runs migrations, Node version from `engines` | `Procfile`, deploy config | T3.4, T4.1 | `heroku local` starts both processes, a release run applies migrations once, the app starts with the production build |
| T4.4 | Manual Heroku deploy (Heroku Postgres, config vars, seed reset) with the steps written down, README, GIF, `docs/decisions.md`, k6 load test | deploy docs, `docs/decisions.md`, `README.md`, the `demo:reset` script | T4.2, T4.3 | Phase 7 verify passes, the written deploy steps work from a clean checkout |

# Always running

| Agent | Job |
|---|---|
| Reviewer | Reviews each task branch after handoff, with the `review-invariants` skill |
