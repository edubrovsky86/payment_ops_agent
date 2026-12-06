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
- **Add an interface only when** there are two real implementations, the dependency is an external system (rail, LLM, clock), or a service with real branching is unit-tested against a mock store. Declare it next to its consumer, or in a file of its own when several modules use it (`ledger/ledger.types.ts`).
- **The money, ledger and gateway core stays our own code**, not a library. The `prune` skill reviews the rest for hand-rolled code.
- **Parse at every boundary** (HTTP bodies, env, `jsonb`, rail messages, LLM output) with Zod, then trust the types. No `as` on outside data.
- **Errors** are domain error classes (subclasses of those in `contract/errors/app.errors.ts`) that carry a status and the original `cause`, and are thrown. Only the error middleware turns them into responses and logs them.
- **Time comes from the injected `Clock`** and is stored as `timestamptz` (UTC). **Config comes from `src/config/env.ts`**, the only reader of `process.env`.
- **Logs** are structured (Pino, injected), carry the request id, are written once at the boundary, and never contain secrets or personal data.
- **Deny by default.** Every `/api` route needs a session (`requireSession` in `createApp.ts`) and a role (`requireReviewer`), unless it is on the public list in `src/server/README.md`.
- **SQL is parameterized** (Kysely, its `sql` tag, or `$1` placeholders), never built from strings.
- **Boundaries.** `app/` imports only `contract/`, which imports nothing from `src/` or `app/`. All reads and writes go through `/api` (Express runs first and hands other requests to Next). Front-end rules: `app/AGENTS.md`.

## Code style

- **The compiler stays at its strictest:** `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `noImplicitOverride` are never turned off.
- **One concept per file:** a type, its Zod schema and its functions.
- **At most one class per file, holding only the class and what it needs**, above it. Anything the class doesn't use (a factory, a builder, a loop) goes to its own file. When the file gets too big, move some or all of what the class needs (helpers, types, constants) to files beside it.
- **Error classes live only in `.errors.ts` files, beside the code that throws them**: named after that file (`openProposal.errors.ts`), or after the domain when several files in the directory throw them (`payment.errors.ts`, `tools.errors.ts`).
- **File order:** imports, then types, interfaces, `as const` objects and constants, then module-level helpers, then the code that uses them. A type derived from a value (`z.infer<typeof schema>`, `(typeof X)[keyof typeof X]`, a story's `StoryObj<typeof meta>`) sits right below that value. Named helpers sit at module level, not inside another function, and take what they use as parameters, so the signature says what they use; inline callbacks (`map`, `.then`) and a React component's event handlers are fine.
- **Define things where they are first needed, in the smallest file of their domain**, never in a big shared file. A file of only types is a last resort, for types no single file owns (an interface several modules use, such as `ledger/ledger.types.ts`, or the `contract/` shared by `app/` and `src/`) or whose owner its own helpers import, where defining them there would make an import loop (`decisions/decisionOutcome.types.ts`).
- **A file holds one function, or a few that belong together, with the types and constants only they use.** Several functions may share a file while it stays small. When it also carries types or constants for different functions, each function that has its own moves to a file named after it (`approveBlockedReason.ts` for `approveBlockedReason`), its types and constants at the top. A tiny helper used by one function stays beside it; one used by several gets its own file. Around 300 lines is also the point to split, even for one kind of code. Never one big helpers file: a pure group shares a file only when it is one concern (`reviewerChecks.ts`), and is unit-tested without mocks. A long operation leaves the `.service.ts` a thin entry point (`proposalSubmission.ts`); small helpers that do I/O stay beside their caller. Don't create a file a reader wouldn't miss.
- **Group a file and the files it is split into in a directory** named for them, with the main file as its entry point (`gateway/proposals/decisions/`: `proposalDecisions.ts`, `reviewerChecks.ts`, `decisionOutcome.types.ts`). A module with several flows has a directory per flow, whose entry point is a `.service.ts` file, and keeps the shared model at its top level (`payments/`, `gateway/`).
- **Each `src/` module's `index.ts` is its public API**: it re-exports only what other modules use, and other modules import only from it (`from '../gateway'`). The module's own files never import their index. Composition roots (`main.ts`, `wiring.ts`), `src/testing/`, `src/evals/` and tests may reach in. No other barrels. dependency-cruiser enforces this, and forbids import loops between files or folders.
- **Names:** files and directories are camelCase; React components are PascalCase (`CaseDetailSection.tsx`). A file is named `<domain>.ts`, `<role>.ts` or `<domain>.<role>.ts`. A **role** is a kind of file that many modules have and that readers or tools look for (dependency-cruiser finds `main.ts` and `wiring.ts`, the coverage settings find `.repository`). The roles are `.service`, `.repository`, `.routes`, `.helpers`, `.errors`, `.types`, `.consts` and `.enums`. A file with no functions or classes is `.types` when it declares types, interfaces or Zod schemas (with their tag objects: `demoApi.types.ts`), `.enums` when it holds only `as const` value sets and their unions (`case.enums.ts`), and `.consts` for other constants and the type of its own data. A module has at most one entry point and one composition root, so they are named for the role alone: `main.ts` and `wiring.ts` (`src/server/main.ts`). `.test`, `.spec` (Playwright) or `.stories` go on top (`payment.service.test.ts`). Any other file is named for what it does, with no role (`caseProcessorLoop.ts`). Names a tool fixes stay as they are (`__tests__`, Next.js's `not-found.tsx`, `.storybook`). Lint enforces the names; add a new role here and to the lint rule together. Blank lines separate a function's steps (setup, each action, the return).
- **Ids and amounts are branded** (`contract/ids/entityIds.types.ts`, `MinorUnits`), so a `PaymentId` can't go where a `CaseId` belongs. A new id type gets a branded schema there.
- **Data types have `readonly` fields;** build a changed copy instead of mutating.
- **No `enum`.** Use an `as const` object and the union of its values.
- **States are discriminated unions.** The `type` tag is the interface name with a lowercase first letter, taken from one `as const` object per variants file (`TransferEventType.TransferSettled`). Lint rejects retyped tags and switches that don't end in `return assertNever(x)`.

  ```typescript
  export const TransferEventType = { TransferSettled: 'transferSettled', TransferRejected: 'transferRejected' } as const

  export interface TransferSettled {
    readonly type: typeof TransferEventType.TransferSettled
    readonly paymentId: PaymentId
  }

  export type TransferEvent = TransferSettled | TransferRejected

  switch (event.type) {
    case TransferEventType.TransferSettled:
      return settle(event)
    case TransferEventType.TransferRejected:
      return reject(event.reasonCode)
    default:
      return assertNever(event)
  }
  ```

- **A table with one entry per union member** is typed `Readonly<Record<Union, Value>>`, so a missing entry fails at the table. When its keys or values are also used as types (`keyof typeof X`), use `as const`, adding `satisfies Record<K, V>` where a union already names the keys.
- **TSDoc** says what the name can't: guarantees, units, errors thrown, and why a business threshold has its value. `@param` and `@returns` only when they add something; `@throws` for domain errors a caller should handle. Describe the code as it is: no "new", "improved" or history.

**Lint enforces the boundaries and much of the style** (`npm run lint`: ESLint, dependency-cruiser, knip). Fix what it reports.

## Testing

Mocks, assertions, stories and coverage: [TESTING.md](TESTING.md).

- **Pure logic** (decisions, money math, transitions) is pulled out of services and unit-tested without mocks. Try this first.
- **Services** with real branching over stored data (error paths, retries, replays) are unit-tested with a mock store.
- **Repositories** (SQL, constraints, locks, triggers) get integration tests against Postgres only.

## Done

Scripts are in `package.json`. Before a commit, these pass (the pre-commit hook runs them): `npm run test:coverage`, `npm run lint`, `npm run format:check`, `npm run type-check` and `npm run test:stories`. CI adds `npm run build`, `npm audit`, `npm run test:integ` and `npm run test:e2e` (both need Postgres). After a migration, run `npm run db:migrate` and `npm run db:types`. For a UI change, open the page with `npm run dev`.

**Pushing:** you may push `main` to `origin` (GitHub, `edubrovsky86/payment_ops_agent`) once every gate passes, including the integration and Playwright tests. `docs/_*` stays local.

## How work is run

- **Independent review** runs the `review-invariants` skill on the diff. Parallel parts may share one reviewer.
- **Open review findings come before refactors** when the latest architecture or front-end review ranks them higher.
- **Paid model calls:** `npm run evals -- --real`, `npm run case-processor` while an `ANTHROPIC_API_KEY` is set (`.env.local` has one), and the real-model eval workflow. Free: unit, integration and Playwright tests, `npm run evals` with scripted models, and `npm run dev` (the web process never calls the model).
- **Parallel work** runs with the `orchestrate` skill.

## Where to look

**Module rules live in the module's `README.md`** (postings, reason codes, policy values, lifecycles). A `CLAUDE.md` beside it containing `@README.md` makes Claude Code load it when you open a file there; give every new module README one.

| When | Read |
|---|---|
| Domain terms, and which README holds a finance rule | [docs/domain.md](docs/domain.md) |
| Why something is built the way it is, accepted limits | [docs/decisions.md](docs/decisions.md) |
| How the parts fit together (diagrams), or drawing one | [README.md](README.md) (How it works), [db/README.md](db/README.md), module READMEs, the `diagrams` skill |
| Writing tests | [TESTING.md](TESTING.md) |
| Deploying | [docs/deploy.md](docs/deploy.md) |
| Directory layout | [README.md](README.md) (Directory structure) |

**Diagram pages** (the `diagrams` skill): `https://edubrovsky86.github.io/payment_ops_agent/`, built by `npm run diagrams:site`, published on push to `main`.
