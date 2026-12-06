# Payment Ops Agent

An exceptions desk for failed simulated EUR (SEPA) and USDC payments: the agent proposes a fix, a deterministic gateway decides, a human approves, and only the gateway writes to a double-entry, append-only Postgres ledger. Product and stack: [docs/product.md](docs/product.md). It is a demo of agentic work in banking operations; check new features against [docs/product.md](docs/product.md).

## Money and the ledger

Breaking one of these is a serious bug. The database enforces them too (constraints and triggers).

- **Money is `bigint` minor units** (`MinorUnits`, from `contract/money`), always paired with its currency. Each currency has its own scale (EUR 2, USDC 6). Never a JS `number`, never assume 2 decimals, never add different currencies, no decimal library. JSON carries amounts as decimal strings; Zod parses them back to `bigint`.
- **Double-entry.** Every transaction has at least two entries that sum to zero. Check it in code before writing.
- **Append-only.** Never `UPDATE` or `DELETE` ledger rows. Fix a posting with a reversing transaction linked to the original.
- **Idempotency keys** on every mutation that moves money or writes ledger entries.
- **One database transaction per operation.** Ledger entries and the operation's other writes (case status, approval, audit entry) commit together.
- **Check, then write, in one transaction, with a lock** (`FOR UPDATE` or `UPDATE … WHERE status = $from`). Two concurrent requests must not both pass the check.
- **Balances are derived** (`SUM` over entries), never stored.
- **Migrations are immutable once merged.** Fix one with a new migration, and regenerate `src/db/schema.ts` (`npm run db:types`) in the same change.

## The LLM

- **Structured output only.** Validate the model's JSON with Zod. Never parse its text with string splitting or regex.
- **No personal data in prompts.** Identifiers become tokens (`src/pseudonym/`), tools resolve them server-side, and the gateway maps them back.
- **Advisory only.** Model output never triggers a ledger write, refund or retry without the gateway's deterministic checks and a human approval.
- **Timeouts and fallback.** Every model call has `AbortSignal.timeout` and falls back to escalating the case. A slow model never blocks payment processing.
- **Log** the prompt version, model, latency and token usage (with tokenized inputs).

## Design

- **Pure core, I/O at the edges.** Business rules, money math and state transitions are pure functions; database, network and model calls wrap around them.
- **Inject dependencies** once, through a constructor or factory. No module-level singletons in business logic.
- **Add an interface only when** there are two real implementations, the dependency is an external system (rail, LLM, clock), or a service with real branching is unit-tested against a mock store.
- **The money, ledger and gateway core stays our own code**, not a library.
- **Parse at every boundary** (HTTP bodies, env, `jsonb`, rail messages, LLM output) with Zod, then trust the types. No `as` on outside data.
- **Errors** are domain error classes (subclasses of those in `contract/errors/app.errors.ts`) that carry a status and the original `cause`, and are thrown. Only the error middleware turns them into responses and logs them.
- **Time comes from the injected `Clock`** and is stored as `timestamptz` (UTC). **Config comes from `src/config/env.ts`**, the only reader of `process.env`.
- **Logs** are structured (Pino, injected), carry the request id, are written once at the boundary, and never contain secrets or personal data.
- **Deny by default.** Every `/api` route needs a session (`requireSession` in `createApp.ts`) and a role (`requireReviewer`), unless it is on the public list in `src/server/README.md`.
- **SQL is parameterized** (Kysely, its `sql` tag, or `$1` placeholders), never built from strings.
- **Boundaries.** `app/` imports only `contract/` (except `app/apiClient/serverApiClient.ts`, which reads `src/config/env`), and `contract/` imports nothing from `src/` or `app/`. All reads and writes go through `/api` (Express runs first and hands other requests to Next). Front-end rules: `app/AGENTS.md`.

## Code style

**Read [CODE_STYLE.md](CODE_STYLE.md) before writing or reviewing code:** file layout, names, types and unions, TSDoc. Lint enforces much of it (`npm run lint`: ESLint, dependency-cruiser, knip); fix what it reports.

## Testing

**Read [TESTING.md](TESTING.md) before and after any code change:** which tests a change needs, where they go and how they are written.

## Done

Scripts are in `package.json`. Before a commit, these pass (the pre-commit hook runs them): `npm run test:coverage`, `npm run lint`, `npm run format:check`, `npm run type-check` and `npm run test:stories`. CI adds `npm run build`, `npm audit`, `npm run test:integ` and `npm run test:e2e` (both need Postgres). After a migration, run `npm run db:migrate` and `npm run db:types`. Open UI changes with `npm run dev`.

**Pushing:** you may push `main` to `origin` (GitHub, `edubrovsky86/payment_ops_agent`) once every gate passes, including the integration and Playwright tests. `docs/_*` stays local.

## How work is run

- **Independent review** runs the `review-invariants` skill on the diff. Parallel parts may share one reviewer.
- **Open review findings come before refactors** when the latest architecture or front-end review ranks them higher.
- **Paid model calls:** `npm run evals -- --real`, `npm run case-processor` while an `ANTHROPIC_API_KEY` is set (`.env.local` has one), and the real-model eval workflow. Free: unit, integration and Playwright tests, `npm run evals` with scripted models, and `npm run dev` (the web process never calls the model).

## Where to look

**Module rules live in the module's `README.md`** (postings, reason codes, policy values, lifecycles). A `CLAUDE.md` beside it containing `@README.md` makes Claude Code load it when you open a file there; give every new module README one.

**Diagrams change with the code they show**, in the same commit: a migration updates the ER diagram in `db/README.md`, a status or transition change updates that module's state diagram, a new process, module or external call updates the overviews in `README.md`. Redraw from the code (`diagrams` skill), not from the old picture.

| When | Read |
|---|---|
| Domain terms, and which README holds a finance rule | [docs/domain.md](docs/domain.md) |
| Why something is built the way it is, accepted limits | [docs/decisions.md](docs/decisions.md) |
| How the parts fit together (diagrams), or drawing one | [README.md](README.md) (How it works), [db/README.md](db/README.md), module READMEs, the `diagrams` skill; `npm run diagrams:site` builds the pages published on push to `main` |
| Deploying | [docs/deploy.md](docs/deploy.md) |
| Directory layout | [README.md](README.md) (Directory structure) |
