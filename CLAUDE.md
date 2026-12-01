# Payment Ops Agent

An exceptions desk for failed simulated EUR (SEPA) and USDC payments: the agent proposes a fix, a deterministic gateway decides, a human approves, and only the gateway writes to a double-entry, append-only Postgres ledger. Read [docs/product.md](docs/product.md) for the product and stack. It is a demo for the role in [docs/_role.md](docs/_role.md); check new features against it.

## Money and the ledger

These are the product. Breaking one is a serious bug, so the database enforces them too (constraints and triggers), not only the app.

- **Money is `bigint` minor units** (`MinorUnits`, from `contract/money`), always paired with its currency. Each currency has its own scale (EUR 2, USDC 6). Never use a JS `number` for money, never assume 2 decimals, never add amounts of different currencies, no decimal library. Amounts cross JSON as decimal strings and Zod parses them back to `bigint`.
- **Double-entry.** Every transaction has at least two entries that sum to zero. Check it in code before writing.
- **Append-only.** Never `UPDATE` or `DELETE` ledger rows. Fix a posting with a reversing transaction linked to the original.
- **Idempotency keys** on every mutation that moves money or writes ledger entries.
- **One database transaction per operation.** Ledger entries and every other write of the same operation (case status, approval, audit entry) commit together.
- **Check, then write, in the same transaction, with a lock.** A balance or status check and the write that depends on it run in one transaction, using `FOR UPDATE` or a conditional `UPDATE … WHERE status = $from`. Two concurrent requests must not both pass the check.
- **Balances are derived** (`SUM` over entries), never stored.
- **Migrations are immutable once merged.** Fix one with a new migration, and regenerate `src/db/schema.ts` (`npm run db:types`) in the same change.

## The LLM

- **Structured output only.** Validate the model's JSON with Zod. Never parse its text with string splitting or regex.
- **No personal data in prompts.** Identifiers become tokens (`src/pseudonym/`), tools resolve them server-side, and the gateway maps them back.
- **Advisory only.** Model output never triggers a ledger write, refund or retry without the gateway's deterministic checks and a human approval.
- **Timeouts and fallback.** Every model call has `AbortSignal.timeout` and falls back to escalating the case. A slow model never blocks payment processing.
- **Log** the prompt version, model, latency and token usage (with tokenized inputs).

## Design

- **Pure core, I/O at the edges.** Business rules, money math and state transitions are pure functions of their inputs. Database, network and model calls wrap around them.
- **Inject dependencies** through a constructor or factory, once. No module-level singletons in business logic.
- **Add an interface only when** there are two real implementations, the dependency is an external system (rail, LLM, clock), or a service with real branching is unit-tested against a mock store (see Testing). Declare it next to the code that consumes it, not in a file of its own. A pass-through doesn't get one.
- **Group by concept, not one function per file.** A file can hold a type, its Zod schema, its errors and the functions that work on it. Split a file when it covers two concepts or grows past about 300 lines. A new file is for a new concept; a constant, type or error lives in the file of the concept that owns it. No `utils`, `helpers`, `types.ts` or `constants.ts` grab-bags.
- **Before adding a file, interface, constant or abstraction, ask whether a reader would miss it if it were inlined.** A wrong abstraction costs more than a little repetition.
- **Write less code.** Before writing a utility, script or wrapper, check whether the stack already does it (Node, Zod, Kysely, Express, Next, the existing dependencies), then whether a well-maintained library does; write it yourself only when neither fits. A dependency must earn its weight: dev-only tools are cheap, server runtime ones add install size and supply-chain surface, and anything imported by client components ships to every user, so check its bundle cost.
- **Don't over-engineer; prefer a library to verbose code.** When the stack (Node, Zod, Kysely, Express, Next) or a well-maintained library already does the job, use it instead of writing and testing your own. Dev tools and server code may take a library freely. Code that ships to the browser (anything a `'use client'` file imports) takes one only when it is worth its bundle size, so check that first. The money, ledger and gateway core stays our own code. The `prune` skill reviews the repo for this.
- **Parse at every boundary** (HTTP bodies, env, `jsonb`, rail messages, LLM output) with Zod, then trust the types. Don't silence the compiler with `as` on outside data.
- **States are discriminated unions** handled exhaustively (`switch` with `assertNever`). Tags come from one `as const` object per concept (the file declaring the variants); see [docs/coding-style.md](docs/coding-style.md).
- **Errors** are domain error classes (`src/errors`, `contract/errors`) that carry a status, keep the original `cause`, and are thrown. Express handlers throw; the error middleware is the only place that turns errors into responses and logs them.
- **Time comes from the injected `Clock`**, never `Date.now()` or `new Date()` in business logic. Store `timestamptz` (UTC).
- **Config** is read only in `src/config/env.ts`.
- **Logs** are structured (Pino, injected), carry the request id, are written once at the boundary, and never contain secrets or personal data.
- **Boundaries.** `app/` (the Next UI) imports only `contract/`, which imports nothing from `src/` or `app/`. All reads and writes go through `/api` (Express runs first and hands every other request to Next). Front-end rules are in `app/CLAUDE.md`.

**Lint enforces** (don't restate it, fix what it reports): no `any`, explicit return types in `src/`, no `console`, `process.env` only in config, at most 3 positional parameters, no magic numbers, regexes or string union tags, `_`-prefixed private members, type-only imports, floating promises, exhaustive switches, the `contract/` and `app/` import boundaries, no import loops between folders (sub-folders of `contract/` excepted) and no runtime import loops between files (dependency-cruiser, `npm run check:cycles`), a current module graph (`npm run diagrams`), `Date` only through the `Clock`, no unused `eslint-disable`. In `app/`: only Tailwind classes built from the theme tokens (no arbitrary values, conflicting or duplicate classes, class order as Prettier sorts it), `button`, `input`, `select`, `textarea`, `table` and `h1`–`h6` only inside `app/components/ui/`, `jsx-a11y`'s recommended rules and the Rules of React (`react-hooks`). Give every `eslint-disable` a reason after `--`.

**When a rule seems to force worse code, say so** instead of working around it.

## Testing

Read [TESTING.md](TESTING.md) before writing or changing tests. In short:

- **Pure logic** (decisions, money math, transitions) is pulled out of services and unit-tested without mocks. Try this first.
- **Services** with real branching over stored data (error paths, retries, replays) are unit-tested with a mock store. A mock with behavior of its own (an in-memory store such as `MockLedger`) passes the same contract suite as the real repository (`src/testing/mocks/contracts/`); a `vi.fn` stub that only returns what each test sets up needs none. Test doubles are called mocks.
- **Repositories** (SQL, constraints, locks, triggers) get integration tests against Postgres only.
- The LLM, the rails and the clock are always mocked in unit tests.
- Test behavior through a module's public functions, not one test file per tiny file.
- UI components are tested through their Storybook stories, which run as render, interaction and axe tests (`npm run test:stories`).

## Commands and done

```bash
npm run dev            # Express + Next in dev mode
npm test               # unit tests
npm run test:integ     # integration tests (Postgres)
npm run test:e2e       # Playwright demo path (Postgres, app and case processor)
npm run test:coverage  # unit tests with coverage
npm run test:stories   # every Storybook story as a render, interaction and axe test (Chromium)
npm run storybook      # Storybook on port 6006, to build and check components on their own
npm run diagrams       # regenerate docs/architecture/module-graph.md
npm run lint           # cycle check, module graph check, ESLint (including the Tailwind and accessibility rules)
npm run format         # Prettier
npm run type-check
npm run build          # next build
npm run db:migrate     # apply migrations
npm run db:types       # regenerate src/db/schema.ts
npm run db:seed        # demo accounts and data
npm run case-processor # the case processor process
```

Pre-commit runs unit tests with coverage, lint, format check, type-check and the story tests. CI also runs the build, `npm audit`, integration tests and the Playwright path, which runs an axe scan on every page it visits. Never skip hooks.

**Pushing:** you may push `main` to `origin` (GitHub, `edubrovsky86/payment_ops_agent`) once every gate passes, including the integration and Playwright tests. Never force-push, never push other branches unless asked, and never commit secrets: `.env*` files except `.env.example` and `docs/_*` stay local.

**Done means verified:** the gates pass, and for a UI change the page was opened with `npm run dev`. Say what you ran. Commit messages follow Conventional Commits.

## How work is run

- **Every code change gets an independent review before it is committed or merged.** Start a fresh agent that did not write the code and have it run the `review-invariants` skill on the diff; fix or answer its findings. Docs-only and one-line changes are exempt. This is a standing request: no need to ask before starting the reviewer. Parallel parts may share one reviewer that reviews each branch in turn, when one standard and a view across the parts help more than separate reviewers would.
- **Open review findings come before refactors.** When the latest architecture or front-end review ranks a finding above a refactor or a polish task, do the finding first.
- **Decide sequential or parallel per task, and say which and why before starting.** Parallel pays off only when the work splits into parts that each own their files, need no shared change while they run, and are big enough to beat each agent's cold start and the merge. Work is sequential when it crosses module boundaries (renames, shared types, removing an interface its consumers in other modules use), is one mechanical pass (a codemod), is small, or is risky core code (ledger, gateway). Mixed work does the shared part first, sequentially, then the independent parts in parallel.
- **Never call the real model without the human's approval for that run**: it costs money. That means no `npm run evals -- --real`, no `npm run case-processor` while an `ANTHROPIC_API_KEY` is set (`.env.local` has one; every agent-route case becomes a paid call), and no manual run of the real-model eval workflow. Free and allowed: unit, integration and Playwright tests (they never pass the key on), `npm run evals` with scripted models, and `npm run dev` (the web process never calls the model).
- **Parallel work needs the human's go-ahead** (it costs more) and runs with the `orchestrate` skill: one worktree per part, at most 4 at once, each reviewed before merge.

## Where to look

| When | Read |
|---|---|
| Payments, rails, reason codes, postings, rules, policy values, the agent | [docs/domain.md](docs/domain.md) |
| Why something is built the way it is, accepted limits | [docs/decisions.md](docs/decisions.md) |
| How the parts fit together (diagrams), or drawing one | [docs/architecture/](docs/architecture/README.md), [db/README.md](db/README.md), the `diagrams` skill |
| Writing tests | [TESTING.md](TESTING.md) |
| Union tags, naming, TSDoc tone | [docs/coding-style.md](docs/coding-style.md) |
| Changing a module | its `README.md`, if it has one |
| Deploying | [docs/deploy.md](docs/deploy.md) |
| Directory layout | [README.md](README.md) |

A module README is optional. Write one when a reader can't get the module's concepts, rules or limits from its name, and describe what lasts, not lists of files, classes or helpers. After changing code, update the README if what it says is now wrong.
