# Payment Ops Agent

An exceptions desk for a small bank: when a simulated euro or stablecoin payment fails, it figures out why, proposes a fix, gets a human's approval, and posts the fix to the ledger. The AI never moves money on its own. The rails are simulated, and the login is a mock role picker, not real authentication. See [docs/product.md](docs/product.md) and [docs/plan.md](docs/plan.md).

## Directory structure

| Path | Purpose |
|---|---|
| `src/config/` | `env.ts`, the only reader of `process.env` (validated with Zod) |
| `src/errors/` | Domain error classes |
| `src/types/` | Branded types, currencies and scales, constants, shared interfaces, Zod schemas |
| `src/logger/` | Pino setup and child-logger factory |
| `src/db/` | Connection pool, Kysely client, transaction helper |
| `src/ledger/` | Accounts, posting transactions, balances, reversals |
| `src/payments/` | Payment API logic, lifecycle state machine, holds |
| `src/rails/` | `Rail` interface, SEPA and stablecoin simulators, reason codes |
| `src/screening/` | Sanctions list and fuzzy name matching (deterministic, no LLM) |
| `src/rules/` | Deterministic exception rules |
| `src/agent/` | Tools, prompts, tool-use loop, proposal schema |
| `src/pseudonym/` | Replaces identifiers with tokens before prompting, and maps them back for the gateway |
| `src/auth/` | Mock authentication: signed role cookie, session and `requireRole` middleware |
| `src/server/` | Express app: middleware, `/api` routes, Next request handler, startup and shutdown |
| `src/gateway/` | Policy checks and approvals; the only writer of fixes to the ledger |
| `src/cases/` | Case queue, evidence bundles, audit log |
| `src/case-processor/` | Separate process: claims cases with a lease, runs rules, agent and gateway |
| `src/testing/mocks/` | In-memory mocks with shared contract tests |
| `src/evals/` | Eval fixtures, graders, runner |
| `src/*/README.md` | What each module contains, its entry points and dependencies |
| `src/**/__tests__/` | Unit tests, next to the code they test |
| `app/` | Next.js pages and components (thin; data from `/api` through `app/api-client/`) |
| `db/migrations/` | Hand-written SQL migrations: tables, triggers, constraints |
| `db/seed/` | Demo accounts and failed-payment batches |
| `scenarios/` | Rail simulator scenario files (JSON) |
| `tests/integration/` | Integration tests against a real Postgres |
| `tests/e2e/` | Playwright demo path (`npm run test:e2e`): needs a throwaway database in `DATABASE_URL`, starts the web process and the case processor itself |
| `.github/` | CI workflows |
| `Procfile` | Heroku processes: `web` (Express serving Next) and `case-processor` |
| `docs/` | Product, domain, plan, process, tasks, coding style |
