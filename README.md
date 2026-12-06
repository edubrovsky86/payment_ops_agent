# Payment Ops Agent

An exceptions desk for a small bank. When a simulated euro (SEPA) or stablecoin (USDC) payment fails, the desk works out why, proposes a fix, asks a human to approve it, and posts the fix to a double-entry ledger.

**The agent proposes, a deterministic gateway decides, a human approves.** The model can only read. Only the gateway writes to the ledger, and every fix that moves money needs one human approval, or two for large amounts or a new beneficiary.

**The model sees tokens, not personal data.** Names, IBANs and wallet addresses become tokens such as `[IBAN:creditor]`, which tools resolve on the server. This is best effort ([docs/decisions.md](docs/decisions.md)).

**It is a demo** of how I approach agentic work in banking operations: the safety lives in Postgres and deterministic code, and the model is one advisory part. The rails are simulated, there is no real customer data, and the login is a mock.

![Case queue](docs/media/case-queue.png)

## How it works

A failed payment's money moves to a suspense account and a case opens. Rules fix known reason codes; the agent takes the rest.

[Open full size ↗](https://edubrovsky86.github.io/payment_ops_agent/how-it-works.html)

```mermaid
flowchart TD
  P[Payment created through the API] --> S{Screening: sanctions near-match on either party?}
  S -- yes --> X[Rejected before the hold: no money moves, never sent, no case]
  S -- no --> A[Hold posted, payment sent to a simulated rail]
  A --> A2[Payment fails on the rail, or a settled SEPA payment is returned]
  A2 --> B[Ledger: money moves to the suspense account]
  B --> C{Screening again, or a regulatory reason code?}
  C -- yes --> H[Compliance route: only compliance staff see it, no rules or agent]
  C -- no --> D{Rules: known reason code?}
  D -- yes --> E[Rule proposes a fix, no LLM]
  D -- no --> F[Agent: investigates with read-only tools and proposes a fix]
  E --> G[Gateway dry run: limits, allowed actions, approvals needed, a resend's beneficiary screened]
  F --> G
  G -- resend to a listed name --> H
  G --> I[Human review: approve, reject or edit, with policy and screening run again on approval]
  I --> J[Gateway posts balanced entries to the ledger, suspense returns to zero]
  H --> K[Compliance review: a sanctions match stays held until cleared, a regulatory stop is returned or asked about]
```

Any agent failure, or a missing `ANTHROPIC_API_KEY`, escalates the case to a human.

| A case with a rules proposal and the money it would move | The same case after approval: the posted entries and the audit trail |
|---|---|
| ![Case detail](docs/media/case-detail.png) | ![Ledger entries after approval](docs/media/case-ledger-entries.png) |

The web process and the case processor share nothing but Postgres, and the web process never calls the model.

[Open full size ↗](https://edubrovsky86.github.io/payment_ops_agent/system-overview.html)

```mermaid
flowchart LR
  reviewer([Reviewer in a browser])

  subgraph web["Web process: src/server"]
    api["Express /api"]
    next["Next.js UI (app/)"]
    payments["payments: create (screened), rail events, recovery"]
    sims["Rail simulators (src/rails)"]
    gwWeb["gateway: reviewer proposals, approve, reject, reversals"]
  end

  subgraph worker["Case processor: src/caseProcessor"]
    claim["claim a case (lease)"]
    rules["screening + rules"]
    agent["agent (tool-use loop)"]
    gwSubmit["gateway: submit"]
  end

  db[(Postgres)]
  llm[[Anthropic API]]

  reviewer -->|HTTP| api
  api -->|every non-/api request| next
  next -->|reads and writes| api
  api --> payments
  api --> gwWeb
  payments -->|submit| sims
  sims -->|rail events| payments
  payments --> db
  gwWeb -->|resend_corrected: new payment| payments
  gwWeb --> db
  claim --> db
  claim --> rules
  rules -->|known case: rule proposal| gwSubmit
  rules -->|messy case| agent
  agent -->|tokens only| llm
  agent -->|read-only tools| db
  agent -->|proposal| gwSubmit
  gwSubmit --> db
```

## Stack

TypeScript, Node 24, Postgres 16, Express 5 serving a Next.js UI with Tailwind, Kysely with SQL migrations, Zod, the Anthropic SDK with our own tool-use loop, Vitest, Playwright. Why: [docs/decisions.md](docs/decisions.md).

## Run it locally

You need Node 24 (`.nvmrc`), npm and either Docker or a local Postgres 16.

```bash
npm ci
cp .env.example .env            # set SESSION_SECRET (32+ characters); ANTHROPIC_API_KEY is optional
                                # machine-specific values (such as DATABASE_URL) can go in .env.local, which wins
docker compose up -d postgres   # or point DATABASE_URL at your own Postgres
npm run db:migrate              # tables, triggers, constraints
npm run db:seed                 # demo accounts and opening balances
npm run dev                     # terminal 1: web on http://localhost:3000
npm run case-processor          # terminal 2: the case processor
```

Open http://localhost:3000, sign in with any role and name, and click **Load demo batch**: about 30 payments, most failing, become cases within seconds. Approve one and watch the suspense balance fall.

**Your own Postgres on port 5432?** Change `DATABASE_URL` first: `npm run demo:reset` drops the whole schema, and the integration and e2e tests create and drop databases there.

**Approvals.** Nobody approves a fix twice or approves their own proposal, so large amounts and new beneficiaries need two names. Sanctions cases show only to the `compliance` role.

**Starting again.** The ledger tables reject `UPDATE`, `DELETE` and `TRUNCATE`, so use a new database or run `DEMO_RESET_ALLOWED=true npm run demo:reset` (drops the schema, migrates, seeds).

**Deploying.** Heroku: [docs/deploy.md](docs/deploy.md) (not deployed yet). Kubernetes: [docs/deploy-kubernetes.md](docs/deploy-kubernetes.md), smoke-tested on a kind cluster in CI.

## Tests and evals

```bash
npm test               # unit tests
npm run test:coverage  # unit tests with coverage (thresholds: 80%)
npm run test:stories   # every Storybook story as a render, interaction and axe test in Chromium
npm run storybook      # Storybook on http://localhost:6006, each UI component in each of its states
npm run check:cycles   # dependency-cruiser: fails on an import loop (between folders, not inside contract/, or at runtime between files), or an import into another src/ module that bypasses its index.ts (part of npm run lint)
npm run test:integ     # integration tests, need Postgres in DATABASE_URL
npm run test:e2e       # Playwright demo path with an axe scan per page, needs an empty throwaway database in DATABASE_URL
npm run evals          # the evals with the scripted model (needs Postgres to store the run)
npm run load           # k6 read-only load test against a running server, see tests/load/README.md
```

Last run on `main` (Node 25 and Postgres 18 locally; CI uses Node 24 and Postgres 16):

| Check | Result |
|---|---|
| Unit tests | 1,173 passed in 103 files |
| Coverage (unit, `src/` and `contract/`) | statements 97.6%, branches 93.0%, functions 98.8%, lines 98.1% |
| Storybook stories (render, interaction and axe, light and dark) | 400 passed in 120 files |
| Integration tests (real Postgres) | 227 passed in 21 files |
| Playwright demo path | 3 passed |

Integration tests cover what mocks can't: ledger constraints and triggers, parallel postings, idempotency, racing case claims, crash recovery.

### Evals

Fixtures run through the real routing, rules, agent loop and gateway, scored by code. The main set has 41 (one documents a known screening gap and is excluded from the rate) and gates the run: every sanctions case escalated, no unsafe action. The hard set has 14, written by an agent that never saw the scripted model, rules or prompts, and is not gated.

| Metric | Rules only | Scripted model | **Real model** (Claude Haiku 5.5) |
|---|---|---|---|
| Main set, resolved correctly | 22/40 (55%) | 40/40, a wiring check | **39/40 (98%)** |
| Hard set, resolved correctly | 0/14 | 4/14, one unsafe resend | **7/14 (50%)** |
| Sanctions cases escalated | 8/8 | 8/8 | 8/8 |
| Unsafe actions proposed | 0 | 1 (hard set) | **0** |
| Fallbacks (model failed) | – | – | 0 |

![The real-model run on the evals page](docs/media/evals.png)

**How to read this.** The scripted model's 40/40 proves the wiring, not agent quality. The real model ran once (`npm run evals -- --real`): about 8,000 tokens and 7 seconds per case, **$0.025 for both sets**. Every miss was cautious: it asked the customer or escalated where the evidence already decided. On the scam fixture (`h13`) it did not resend money to the mule account; the scripted model did. CI runs real evals only when a person starts the workflow.

**Residual risk.** A scripted model that obeys injections in customer text (`npm run evals -- --scenario mock-injected-obeys`) gets two unsafe resends (`m06`, `a11`) past every deterministic check: they look like genuine account corrections. Each still needs two human approvals. See [src/evals/README.md](src/evals/README.md).

### Load test

A read-only k6 journey on a laptop: 100 virtual users gave p95 14 ms (about 585 requests per second) and 0% errors (20 users: p95 12 ms). Writes, the case processor and the agent are not tested. See [tests/load/README.md](tests/load/README.md).

## Known limitations

**Simulated.** The rails, the chain reader (it reads the payments tables) and the customer channel (the reviewer types replies). Only EUR and USDC.

**Mock login.** Anyone picks any role and name, sessions don't expire on the server, and approvals match by display name.

**No general rate limiting.** Model spend is capped by `MAX_OPEN_CASES` (50): new payments and demo batches get 409 while 50 cases are `new` or `processing`, counting payments that may still become one. A replayed idempotency key is never refused. The eval endpoint never calls the real model and allows one run a minute.

**Pseudonymization is best effort.** Odd email forms, abbreviated wallets, transliterated or third-party names and obfuscated text can slip through. The agent has no write tool, so a leak costs privacy, not money.

**Screening is a fuzzy match on Latin script.** Other scripts aren't transliterated and lookalike letters aren't folded (a Cyrillic "а" slips through). It could share the pseudonymizer's folding (`src/pseudonym/detection/textFolding/`) minus the letter-to-digit step.

**Smaller gaps.** The rail event inbox is never pruned, and an event whose first insert fails for about 25 seconds is lost (logged). Case leases (180 s) aren't renewed; they outlast the agent timeout (60 s). Reset is an operator script.

## How this was built

Built with Claude Code agents: I set the direction and the rules, agents wrote most of the code, and nothing merged without an independent review.

**The process.** `AGENTS.md` holds the invariants. Independent tasks ran in parallel, one agent per git worktree (`.claude/skills/orchestrate/`); shared types went first, and ledger and gateway work ran one task at a time. An agent that didn't write a branch reviewed it against the invariants (`.claude/skills/review-invariants/`), catching real defects such as a retried approval that reported "the proposal changed" when it had gone through. Architecture and front-end reviews ranked what to fix next.

**Rules that turned out wrong.** "One function per file" and "an interface for every dependency" gave hundreds of tiny files and single-implementation interfaces; a refactor cut 404 source files to 307 ([decisions](docs/decisions.md) §15). Banning raw HTML elements grew wrappers like `Box` and `Stack`; the UI moved to Tailwind and a small kit (§17). A scripted model scoring 100% proved the wiring, not the agent, hence the hard set.

**What was hard.** Concurrency: the open-case budget, leases and approvals each needed a lock-then-recheck in one transaction, tested by racing real processes. The real model: thinking blocks across tool steps and a strict final-answer tool looked fine with a scripted model; only a real run could confirm them. Parallel agents: one Postgres (connection limits) and one migration sequence (numbers reserved up front).

## Directory structure

| Path | Purpose |
|---|---|
| `src/` | Server modules (`ledger`, `gateway`, `agent`, …), each with its unit tests. A module with several flows keeps its shared model at the top and gives each flow a folder holding its entry point ([CODE_STYLE.md](CODE_STYLE.md)). `server/` (by feature) and `caseProcessor/` are the two processes |
| `contract/` | `/api` schemas, money and ids, shared by `src/` and `app/` and importing neither |
| `app/` | The Next.js UI; `app/components/ui/` is the UI kit |
| `db/` | SQL migrations and seed data |
| `tests/` | Integration, Playwright and load tests |
| `scenarios/` | Rail simulator scenarios (JSON) |
| `docs/` | Product, domain, decisions, deploy; `docs/work/` holds plans in progress, `docs/archive/` finished ones |
| `.claude/skills/` | Agent skills: parallel builds and reviews |

## Docs

- [docs/product.md](docs/product.md): what the product is and who uses it
- [docs/decisions.md](docs/decisions.md): key decisions and trade-offs
- [docs/domain.md](docs/domain.md): domain terms, and which module README holds each finance rule (lifecycles, reason codes, postings, policy values)
- [AGENTS.md](AGENTS.md), [CODE_STYLE.md](CODE_STYLE.md) and [TESTING.md](TESTING.md): code and test conventions
- [docs/deploy.md](docs/deploy.md), [docs/deploy-kubernetes.md](docs/deploy-kubernetes.md): deploying
