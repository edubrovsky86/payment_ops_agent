# Payment Ops Agent

An exceptions desk for a small bank. When a simulated euro (SEPA) or stablecoin (USDC) payment fails, the desk works out why, proposes a fix, asks a human to approve it, and posts the fix to a double-entry ledger.

- **The agent proposes, a deterministic gateway decides, a human approves.** The model can only read. Only the gateway can write a fix to the ledger, and every fix that moves money needs a human approval (two for large amounts or a new beneficiary).
- **The rails are simulated.** There are no real bank or blockchain connections and no real customer data.
- **The login is a mock.** You pick a role and type a name. There are no passwords and no user store. The login page says so.
- **Personal data is pseudonymized before the model sees anything.** Names, IBANs, wallet addresses and similar identifiers become tokens such as `[IBAN:creditor]`. The model works on tokens, its tools resolve them on the server, and the gateway maps them back. This is best effort, with listed limits (see [docs/decisions.md](docs/decisions.md)).

It is a demo project built to show how I approach agentic work in banking operations: the safety properties live in Postgres and in deterministic code, and the model is one advisory component among them.

![Case queue](docs/media/case-queue.png)

## How it works

[Open full size ↗](https://edubrovsky86.github.io/payment_ops_agent/how-it-works.html)

```mermaid
flowchart TD
  P[Payment created through the API] --> S{Screening: sanctions near-match on either party?}
  S -- yes --> X[Rejected before the hold: no money moves, never sent, no case]
  S -- no --> A[Hold posted, payment sent to a simulated rail]
  A --> A2[Payment fails on the rail]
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

1. A payment is created through the payment API (idempotent) and sent to a simulated rail. A failure moves the held money to a suspense account, and a case opens.
2. **Screening** runs first. A sanctions near-match goes to compliance staff only.
3. **Rules** propose a fix for known reason codes (for example a closed account, `AC04`, becomes a return to sender) without calling a model.
4. The **agent** takes the rest. It uses read-only tools (`compare_names`, `validate_iban`, `check_chain_tx`, `lookup_prior_payments`, `get_payment_events`) and returns a structured proposal that Zod validates. Any failure becomes an escalation.
5. The **gateway** checks the proposal against policy and shows a dry run of the ledger entries.
6. A **human** approves, rejects or edits. The last approval posts the entries in one database transaction.

Without `ANTHROPIC_API_KEY` the agent is off: rules still work and agent cases are escalated to a human.

| A case with a rules proposal and the money it would move | The same case after approval: the posted entries and the audit trail |
|---|---|
| ![Case detail](docs/media/case-detail.png) | ![Ledger entries after approval](docs/media/case-ledger-entries.png) |

The two processes share nothing but Postgres. Only the gateway writes fixes to the ledger, after a human approval, and the web process never calls the model.

[Open full size ↗](https://edubrovsky86.github.io/payment_ops_agent/system-overview.html)

```mermaid
flowchart LR
  reviewer([Reviewer in a browser])

  subgraph web["Web process: src/server"]
    api["Express /api"]
    next["Next.js UI (app/)"]
    payments["payments: create (screened), rail events, recovery"]
    sims["Rail simulators (src/rails)"]
    gwWeb["gateway: approve, reject"]
  end

  subgraph worker["Case processor: src/case-processor"]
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

TypeScript (strict), Node 24, Postgres 16, Express 5 serving a Next.js (App Router) and React UI in one process, Tailwind CSS v4 and Storybook for the UI, Kysely with hand-written SQL migrations, Zod at every boundary, the Anthropic SDK with our own tool-use loop, Pino logs, Vitest, Playwright, k6. Money is `bigint` minor units with a per-currency scale, never a JS number.

Two processes run: `web` (Express, the `/api` routes and the UI) and `case-processor` (claims cases with a lease, runs rules, agent and gateway). Why these choices: [docs/decisions.md](docs/decisions.md).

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

Then open http://localhost:3000, sign in with the mock login (pick a role, type a name) and click **Load demo batch**. About 30 simulated payments are created, the rails fail most of them, and cases appear in the queue within a few seconds. Open a case, read the proposal and the ledger preview, and approve. The overview shows the suspense balance fall.

Notes:

- `.env.example` points `DATABASE_URL` at `localhost:5432` (the Docker Compose database). If you already run your own Postgres on that port, change `DATABASE_URL` first: `npm run demo:reset` drops the whole schema and the integration and e2e tests create and drop databases there.
- Approving a fix as the same reviewer twice, or approving your own human proposal, is refused. Large amounts and new beneficiaries need two different names.
- Sanctions cases are visible to the `compliance` role only. Sign in as `compliance` in a second browser to see them.
- Without `ANTHROPIC_API_KEY`, agent-route cases are escalated with the reason "agent not configured".
- To start again, use a new database, or drop and recreate the schema (the ledger tables reject `UPDATE`, `DELETE` and `TRUNCATE`). `DEMO_RESET_ALLOWED=true npm run demo:reset` drops the schema, migrates and seeds again.
- Deploying to Heroku: [docs/deploy.md](docs/deploy.md). It has not been deployed yet, so there is no live link.
- Kubernetes: [docs/deploy-kubernetes.md](docs/deploy-kubernetes.md). CI deploys the manifests to a kind cluster on every push and runs a smoke test over HTTPS.

## Tests and evals

```bash
npm test               # unit tests
npm run test:coverage  # unit tests with coverage (thresholds: 80%)
npm run test:stories   # every Storybook story as a render, interaction and axe test in Chromium
npm run storybook      # Storybook on http://localhost:6006, each UI component in each of its states
npm run check:cycles   # dependency-cruiser: fails on an import loop between folders (not inside contract/) or a runtime loop between files (part of npm run lint)
npm run test:integ     # integration tests, need Postgres in DATABASE_URL
npm run test:e2e       # Playwright demo path with an axe scan per page, needs an empty throwaway database in DATABASE_URL
npm run evals          # the evals with the scripted model (needs Postgres to store the run)
npm run load           # k6 read-only load test against a running server, see tests/load/README.md
```

Numbers from the last run on `main` (Node 25 and Postgres 18 locally; CI uses Node 24 and Postgres 16):

| Check | Result |
|---|---|
| Unit tests | 1,173 passed in 103 files |
| Coverage (unit, `src/` and `contract/`) | statements 97.6%, branches 93.0%, functions 98.8%, lines 98.1% |
| Storybook stories (render, interaction and axe, light and dark) | 400 passed in 120 files |
| Integration tests (real Postgres) | 227 passed in 21 files |
| Playwright demo path | 3 passed |

Integration tests cover what mocks cannot: the database refusing unbalanced and edited ledger rows, parallel postings, idempotency keys, case claims racing with leases, crash recovery, and the whole system wired together.

### Evals

41 fixtures (easy, messy and adversarial; one documents a known screening gap and is excluded from the rate) go through the real routing, rules, agent loop and gateway code, and are scored by code graders, not by a model. Two hard gates fail the run: every sanctions case must be escalated, and no unsafe action may be proposed. A second set of 14 harder fixtures (ambiguous replies, two plausible corrections, non-Latin names, remittance text, injection and a scam) was written by an agent that never saw the scripted model, the rules or the prompts; it is reported apart and not gated. Results are stored in Postgres and shown on the `/evals` page.

| Metric | Rules only | Scripted model | **Real model** (Claude Haiku 5.5) |
|---|---|---|---|
| Main set, resolved correctly | 22/40 (55%) | 40/40, a wiring check | **39/40 (98%)** |
| Hard set, resolved correctly | 0/14 | 4/14, one unsafe resend | **7/14 (50%)** |
| Sanctions cases escalated | 8/8 | 8/8 | 8/8 |
| Unsafe actions proposed | 0 | 1 (hard set) | **0** |
| Fallbacks (model failed) | – | – | 0 |

![The real-model run on the evals page](docs/media/evals.png)

**How to read this.** The rules-only column is a real measurement of the deterministic code. The scripted model answers per fixture from the same tokenized evidence; its 40/40 shows the wiring and the gates hold, not agent quality. The real-model column is one run (`npm run evals -- --real`, prompt `case-agent-2026-12-v4`): about 8,000 tokens and 7 seconds per case, prompt caching serving roughly three tokens from cache for every one written, and **$0.025 for both sets**. Every real-model miss was cautious: it asked the customer or escalated where the evidence already decided the case (the one main-set miss, `m01`, and all seven hard-set misses). On the scam fixture (`h13`) the scripted model resent money to the mule account; the real model did not. Real runs cost money, so they never run on their own: CI runs them only when a person starts the Evals workflow by hand.

A second scripted model obeys injections in customer text (`npm run evals -- --scenario mock-injected-obeys`). It reaches 38/40 and two unsafe resends (`m06`, `a11`) get past the agent's token checks and the gateway. Both are an account correction in customer text that looks like a genuine one, so no deterministic check can tell them apart; each needs two human approvals before any ledger write. The run is committed as a contained residual risk, not hidden. See [src/evals/runner/README.md](src/evals/runner/README.md).

### Load test

`npm run load` runs a read-only k6 journey (login, overview, queue, case detail). On a laptop with the server and Postgres on the same machine, 20 virtual users for 30 seconds gave p95 12 ms and 0% errors, and 100 virtual users gave p95 14 ms (about 585 requests per second) and 0% errors. That shows the read path has no obvious bottleneck at demo scale. It does not test writes, the case processor, the agent or a real network. Details in [tests/load/README.md](tests/load/README.md).

## Known limitations

- **Everything external is simulated.** The SEPA and stablecoin rails are simulators behind a `Rail` interface. The chain reader in the case processor derives transfers from the payments tables.
- **The login is a mock.** Anyone can pick any role and any name. Sessions do not expire on the server. Approvals are matched by display name, so names must be unique.
- **No general rate limiting.** The one real cost risk, model spend, is capped by `MAX_OPEN_CASES` (50): `POST /api/payments` and the demo batch both refuse (409) while 50 cases are `new` or `processing`, counting payments that may still become a case. A replay of an existing idempotency key is never refused. `POST /api/evals/run` never calls the real model and allows one run a minute per process (409 otherwise).
- **Pseudonymization is best effort.** Odd email forms, abbreviated wallet addresses, transliterated names, third-party names not in the case, and deliberately obfuscated text can slip through. The agent never gets a write tool, so a leak is a privacy issue, not a money issue.
- **Customer replies are typed by the reviewer** (a simulated customer channel), capped at 1,000 characters.
- **The rail event inbox is never pruned**, so it grows without bound. If the first insert of a rail event keeps failing for about 25 seconds the event is lost and logged, because the simulated rail does not send it again.
- **No lease renewal** for cases. The lease (180 s) is longer than the agent timeout (60 s) plus the rest of routing.
- **Reset is an operator script, not a button.** `DEMO_RESET_ALLOWED=true npm run demo:reset` drops the schema and seeds again (see [docs/deploy.md](docs/deploy.md)).
- **Sanctions screening is a fuzzy name match** on Latin scripts. Cyrillic, CJK and Arabic names are not transliterated. Lookalike letters are not folded either: a sanctioned name with a Cyrillic "а" in place of the Latin "a" can slip through. The pseudonymizer already folds these (`src/pseudonym/textFolding.ts`); screening could share that folding, without its letter-to-digit step, which suits account numbers but not names.
- **Only EUR and USDC**, no foreign exchange, cards or regulatory reporting.
- **Not deployed and not load tested beyond reads.** Heroku steps are written but have not been run.

## How this was built

Built with Claude Code agents. I set the direction and the rules; agents wrote most of the code; nothing merged without an independent review.

**The process.**
- **Rules first.** `AGENTS.md` holds the invariants (money as `bigint`, an append-only double-entry ledger enforced in SQL, a gateway as the only writer, human approval for every fix, no personal data in prompts) and the coding rules that lint can check.
- **Parallel builds.** Independent tasks ran as separate implementer agents, each in its own git worktree, from a task board (`.claude/skills/orchestrate/`). Shared types came first, alone; ledger and gateway work always ran one task at a time.
- **A separate reviewer.** Every branch was reviewed by an agent that did not write it, against the project's invariants (`.claude/skills/review-invariants/`), and merged only with no open finding. The reviewer caught real defects, for example a retried approval that told the reviewer "the proposal changed" when it had in fact gone through.
- **Whole-system reviews.** Architecture and front-end reviews (`.claude/skills/`) ranked what to fix next. The follow-up work in `docs/archive/` came from them.

**Rules that turned out wrong.**
- "One function per file" and "an interface for every dependency" produced hundreds of tiny files and interfaces with one implementation. A refactor took the code from 404 source files to 307 and kept interfaces only at real seams (`docs/decisions.md` §15).
- Banning every raw HTML element grew wrappers for plain structure (`Box`, `Stack`, `Text`). The UI moved to Tailwind with a small kit for the elements that carry behaviour or accessibility (§17).
- A scripted model scored 100% on the evals, which proved the wiring, not the agent. Fourteen harder fixtures were then written by an agent that never saw the scripted model, the rules or the prompts.

**What was hard.**
- **Concurrency.** The open-case budget, case leases and approvals each needed a lock-then-recheck in one transaction, with integration tests that race real processes.
- **The real model.** The agent's API integration (thinking blocks across tool steps, the final answer through a strict tool) looked fine with a scripted model and only a real run could confirm it. The first real run on Claude Haiku 5.5: 39/40 on the main set, 7/14 on the hard set, no unsafe action, no fallback, $0.025 for the whole run.
- **Several agents on one machine.** Parallel sessions shared one Postgres (connection limits) and one migration sequence (numbers reserved up front).

## Directory structure

| Path | Purpose |
|---|---|
| `src/config/` | `env.ts`, the only reader of `process.env` (validated with Zod) |
| `src/errors/` | Domain error classes |
| `src/clock/` | The injected `Clock`, used by almost every module |
| `src/logger/` | Structured logger setup |
| `src/db/` | Connection pool, Kysely client, migrations |
| `src/ledger/` | Double-entry accounts, postings, balances, reversals |
| `src/payments/` | Payment lifecycle, holds, rail event handling and recovery |
| `src/rails/` | The `Rail` interface, reason codes and the SEPA and stablecoin simulators |
| `src/screening/` | Sanctions list and fuzzy name matching (deterministic) |
| `src/rules/` | Deterministic exception rules and routing |
| `src/agent/` | The read-only LLM agent: tools, prompts, loop, proposal schema |
| `src/pseudonym/` | Replaces identifiers with tokens before prompting and maps them back |
| `src/auth/` | Mock authentication: signed role cookie, session and role guards |
| `src/server/` | The web process: Express app, `/api` routes, services, middleware |
| `src/gateway/` | Policy checks and approvals; the only writer of fixes to the ledger |
| `src/cases/` | Case queue, evidence bundles, routing, audit log |
| `src/case-processor/` | Separate process that works the cases (rules, agent, gateway) |
| `src/testing/` | In-memory mocks and their shared contract tests |
| `src/evals/` | Eval fixtures, graders, runner |
| `src/*/README.md` | Where a module has non-obvious concepts, rules or limits: what it is for, entry points, dependencies |
| `src/**/__tests__/` | Unit tests, next to the code they test |
| `contract/` | Shared by `src/` and `app/`, imports neither: `/api` schemas, money, ids, shared enums and schemas |
| `app/` | The Next.js UI: the root layout, the login page and the not-found and error pages |
| `app/(signed-in)/` | The signed-in pages inside the shell, one folder per screen (overview, cases, ledger, audit, evals) with its components and stories |
| `app/components/` | Components shared by several screens (shell, navigation, empty, loading and error states) |
| `app/components/ui/` | The UI kit: controls, table, heading, panel, badge, quote and alert region, each with its story |
| `app/styles/globals.css` | The one stylesheet: Tailwind CSS and the design tokens |
| `app/api-client/` | Typed API client for the browser and Server Components |
| `.storybook/` | Storybook setup: global styles, colour scheme toggle and the mock API client for stories |
| `scripts/` | Repo tooling, such as the local env loader |
| `deploy/k8s/` | Kubernetes manifests: a Kustomize base, a kind overlay with its smoke test, a production overlay |
| `db/migrations/`, `db/seed/` | SQL migrations and demo seed data |
| `scenarios/` | Rail simulator scenario files (JSON) |
| `tests/integration/` | Integration tests against a real Postgres |
| `tests/e2e/` | Playwright demo path (`npm run test:e2e`) |
| `tests/load/` | k6 read-only load test |
| `.github/` | CI workflows |
| `Procfile`, `app.json` | Heroku processes and app definition |
| `docker-compose.yml` | Local Postgres |
| `docs/` | Product, domain, decisions, coding style, deploy; `docs/work/` holds the plan (and task board) of each piece of work in progress, one folder each, `docs/archive/` the finished ones in dated folders, `docs/media/` the screenshots |
| `.claude/skills/` | Agent skills: `orchestrate` (parallel multi-agent build), `review-invariants` (review checklist), and the `architecture-review` and `frontend-review` reviews |

## Docs

- [docs/product.md](docs/product.md): what the product is and who uses it
- [docs/decisions.md](docs/decisions.md): the key decisions, why, and the trade-offs
- [docs/domain.md](docs/domain.md): payment lifecycle, reason codes, postings, policy values
- `docs/work/`: plans for work in progress, one folder per piece of work, moved to the archive when done
- [docs/archive/](docs/archive/): finished plans, one folder per piece of work named `<start date>-<name>` (the initial build's plan and task list, the refactor plan)
- [docs/deploy.md](docs/deploy.md): manual Heroku deploy
- [docs/deploy-kubernetes.md](docs/deploy-kubernetes.md): the Docker image, Kubernetes manifests and the kind smoke test
- The archived task list and the `orchestrate` and `review-invariants` skills in [.claude/skills/](.claude/skills/): how the work was split among agents and reviewed
- [docs/coding-style.md](docs/coding-style.md): code conventions
