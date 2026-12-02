# Payment Ops Agent

An exceptions desk for failed simulated EUR (SEPA) and USDC payments: the agent proposes a fix, a deterministic gateway decides, a human approves, and only the gateway writes to a double-entry, append-only Postgres ledger. Product and stack: [docs/product.md](docs/product.md). It is a demo for the role in [docs/_role.md](docs/_role.md); check new features against it.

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
- **Add an interface only when** there are two real implementations, the dependency is an external system (rail, LLM, clock), or a service with real branching is unit-tested against a mock store. Declare it next to its consumer.
- **Group by concept.** A file holds a type, its Zod schema, its errors and its functions. Split at two concepts or about 300 lines. No `utils`, `helpers`, `types.ts` or `constants.ts` grab-bags.
- **The money, ledger and gateway core stays our own code**, not a library. The `prune` skill reviews the rest for hand-rolled code.
- **Parse at every boundary** (HTTP bodies, env, `jsonb`, rail messages, LLM output) with Zod, then trust the types. No `as` on outside data.
- **States are discriminated unions**, with tags from one `as const` object per concept ([docs/coding-style.md](docs/coding-style.md)).
- **Errors** are domain error classes (`src/errors`, `contract/errors`) that carry a status and the original `cause`, and are thrown. Only the error middleware turns them into responses and logs them.
- **Store time as `timestamptz` (UTC).**
- **Logs** are structured (Pino, injected), carry the request id, are written once at the boundary, and never contain secrets or personal data.
- **Boundaries.** `app/` imports only `contract/`, which imports nothing from `src/` or `app/`. All reads and writes go through `/api` (Express runs first and hands other requests to Next). Front-end rules: `app/AGENTS.md`.

**Lint enforces** (fix what it reports): no `any`, explicit return types in `src/`, no `console`, `process.env` only in `src/config/env.ts`, at most 3 positional parameters, no magic numbers, regexes or string union tags, `_`-prefixed private members, type-only imports, floating promises, exhaustive switches ending in `assertNever`, the `contract/` and `app/` import boundaries, no import loops (dependency-cruiser), no unused files, exports or dependencies (knip), `Date` only through the injected `Clock`, no unused `eslint-disable`. In `app/`: only theme-token Tailwind classes, raw `button`, `input`, `select`, `textarea`, `table` and `h1`–`h6` only in `app/components/ui/`, `jsx-a11y` and the Rules of React. Give every `eslint-disable` a reason after `--`.

## Testing

Details: [TESTING.md](TESTING.md).

- **Pure logic** (decisions, money math, transitions) is pulled out of services and unit-tested without mocks. Try this first.
- **Services** with real branching over stored data (error paths, retries, replays) are unit-tested with a mock store. A mock with behavior of its own (such as `MockLedger`) passes the same contract suite as the real repository (`src/testing/mocks/contracts/`); a `vi.fn` stub needs none. Test doubles are called mocks.
- **Repositories** (SQL, constraints, locks, triggers) get integration tests against Postgres only.
- The LLM, the rails and the clock are always mocked in unit tests.
- Test behavior through a module's public functions, not one test file per tiny file.

## Commands and done

```bash
npm run dev            # Express + Next in dev mode
npm test               # unit tests
npm run test:integ     # integration tests (Postgres)
npm run test:e2e       # Playwright demo path (Postgres, app and case processor)
npm run test:coverage  # unit tests with coverage
npm run test:stories   # every Storybook story as a render, interaction and axe test (Chromium)
npm run storybook      # Storybook on port 6006
npm run lint           # cycle check, knip, ESLint
npm run format         # Prettier
npm run type-check
npm run build          # next build
npm run db:migrate     # apply migrations
npm run db:types       # regenerate src/db/schema.ts
npm run db:seed        # demo accounts and data
npm run case-processor # the case processor process
```

Pre-commit runs unit tests with coverage, lint, format check, type-check and the story tests. CI adds the build, `npm audit`, integration tests and the Playwright path (with an axe scan per page). For a UI change, open the page with `npm run dev`.

**Pushing:** you may push `main` to `origin` (GitHub, `edubrovsky86/payment_ops_agent`) once every gate passes, including the integration and Playwright tests. Never force-push, never push other branches unless asked, and never commit secrets: `.env*` files except `.env.example`, and `docs/_*`, stay local.

## How work is run

- **Independent review** runs the `review-invariants` skill on the diff. Parallel parts may share one reviewer.
- **Open review findings come before refactors** when the latest architecture or front-end review ranks them higher.
- **Sequential:** ledger and gateway work, and anything crossing module boundaries (renames, shared types, removing an interface other modules use).
- **Paid model calls need approval per run:** `npm run evals -- --real`, `npm run case-processor` while an `ANTHROPIC_API_KEY` is set (`.env.local` has one), and the real-model eval workflow. Free: unit, integration and Playwright tests, `npm run evals` with scripted models, and `npm run dev` (the web process never calls the model).
- **Parallel work** runs with the `orchestrate` skill: one worktree per part, at most 4 at once, each reviewed before merge.

## Where to look

| When | Read |
|---|---|
| Payments, rails, reason codes, postings, rules, policy values, the agent | [docs/domain.md](docs/domain.md) |
| Why something is built the way it is, accepted limits | [docs/decisions.md](docs/decisions.md) |
| How the parts fit together (diagrams), or drawing one | [README.md](README.md) (How it works), [db/README.md](db/README.md), module READMEs, the `diagrams` skill |
| Writing tests | [TESTING.md](TESTING.md) |
| Union tags, naming, TSDoc tone | [docs/coding-style.md](docs/coding-style.md) |
| Changing a module | its `README.md`, if it has one |
| Deploying | [docs/deploy.md](docs/deploy.md) |
| Directory layout | [README.md](README.md) (Directory structure) |

**Diagrams:** GitHub shrinks big diagrams, so each `mermaid` block also gets a full-size page on GitHub Pages, built from the Markdown by `scripts/diagramSite.ts` and published by the Diagrams workflow on push to `main`. Every block has an `[Open full size ↗](https://edubrovsky86.github.io/payment_ops_agent/<kebab-name>.html)` line above it (`npm run lint` checks it). Keep a page's name once published (renaming breaks links); preview with `npm run diagrams:site` and open `_site/<name>.html`.
