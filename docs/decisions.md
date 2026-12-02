# Decisions

The key decisions behind the project, each with why it was made and what it costs. Where a decision has accepted limits, they are listed. The domain rules are in [domain.md](domain.md). The original build plan is archived in [archive/2026-11-30-initial-build/plan.md](archive/2026-11-30-initial-build/plan.md).

## 1. Money is `bigint` minor units with a per-currency scale

**Decision.** Every amount is a `bigint` count of the currency's smallest unit, in a branded `MinorUnits` type, always next to its currency. EUR has scale 2 (1 cent is 1 unit), USDC has scale 6 (1 cent is 10,000 units). JSON carries amounts as decimal strings and Zod parses them back. No decimal library.

**Why.** Floats lose cents (`0.1 + 0.2 !== 0.3`), and assuming two decimals silently breaks a six-decimal stablecoin. The branded type and the currency pairing make mixing currencies fail to compile or fail at runtime.

**Trade-off.** Every layer needs a formatting function and string encoding at the edges. A 64-bit column is enough here; an 18-decimal token would need `numeric(78,0)` (see [domain.md](domain.md), Currencies).

## 2. Balances are derived, never stored

**Decision.** A balance is `SUM(entries)`. There is no balance column to update.

**Why.** A stored balance can drift from the entries. A sum cannot.

**Trade-off.** Reads cost more as the ledger grows. At demo scale that is fine. A real system would add periodic checkpoints that are themselves derived and verified.

## 3. The ledger is append-only, and SQL enforces it

**Decision.** Triggers reject `UPDATE`, `DELETE` and `TRUNCATE` on ledger tables. A correction is a new reversing transaction linked to the original, and a transaction can be reversed once. The database also checks that each transaction balances and has one currency, at commit.

**Why.** Correctness should not depend on every code path being careful, or on a prompt. Application checks run first, but the database is the last line.

**Trade-off.** Resetting demo data cannot truncate. It needs a fresh database or a dropped schema (see [deploy.md](deploy.md)).

## 4. Double-entry and mandatory idempotency keys

**Decision.** Every transaction has at least two entries that sum to zero per currency. Every mutation that moves money carries an idempotency key (for example `proposal:<id>:post`), unique in the database. A replay with the same request returns the original, and a replay with a different request is a conflict.

**Why.** Networks retry. A retry must never move money twice.

**Trade-off.** Callers must create and keep keys. Case actions (approve, reject) also require a key, but they are already guarded by case and proposal status, so a replay answers 409 instead of replaying the result.

## 5. The gateway is the only writer, and a human approves every fix

**Decision.** Rules and the agent produce proposals. The gateway runs policy (action allow-list, limits of 100,000 for returns and 25,000 for resends, two approvals from 10,000 and for a new beneficiary, compliance cases limited by why they are there: a sanctions match is held, a regulatory case can be returned or asked about), shows a dry run, and posts only after the required approvals. The author of a human proposal cannot approve it. Rule fixes also need approval.

**Why.** An LLM, or a rule with a bug, should never be able to move money. One write path is easy to review and test, and the dry run shows a reviewer exactly what will post.

**Trade-off.** Throughput is bounded by people. Auto-approving high-confidence rule fixes would be a policy change, not a code change, and was left out on purpose.

## 6. Pseudonymization with tokens

**Decision.** Before prompting, identifiers in the evidence (names, IBANs, wallet addresses, emails, card numbers, free-text hits) become tokens such as `[IBAN:creditor]`. Tools take tokens and resolve them on the server, and tool results are tokenized again. The model's proposal holds tokens. The gateway maps them back, and only in the fields where a token belongs (`creditorName`, `creditorAccount`).

**What it protects.** Raw identifiers never leave the server. A model cannot invent an account number: an unknown or misplaced token blocks the proposal. Customer text written like a token is defused.

**What it does not protect (accepted limits).** It is best effort. Odd email forms, abbreviated addresses, names transliterated from other scripts, third-party names that are not in the case, letters spaced out one by one, and similar obfuscation can pass. Over-redaction is accepted: long digit runs and words that are also part of a known name are redacted. A name written next to a word of the creditor's name becomes a field token, so the model cannot write a corrected name and asks instead. Reasoning text keeps its tokens.

**Trade-off.** The model has less to work with, and this costs some correct fixes. The alternative, sending real data and trusting the provider, is not acceptable for banking data.

## 7. The agent is a read-only tool user with token discipline

**Decision.** The agent has five read-only tools (`compare_names`, `validate_iban`, `check_chain_tx`, `lookup_prior_payments`, `get_payment_events`), and a test checks that none writes. Its own loop on the plain Anthropic SDK has a step limit (8 calls), one timeout for the whole run (60 s) and a Zod-validated final answer. Any failure (timeout, refusal, invalid output, provider error) becomes an `escalate` proposal. Every call logs prompt version, model, latency and token usage. A resend may change only the detail its reason code names (account for `AC01`, name for `BE01`, network for a wrong-network failure).

**Model.** The agent runs on Claude Haiku 5.5 by default (`LLM_AGENT_MODEL`). It has the features the loop needs (strict tools, adaptive thinking, an effort setting) at about a twentieth of Sonnet 5.5's price, and the work is narrow: read a tokenized case, call a few tools, pick one of four actions. The real-model evals decide whether it is good enough; a larger model is one config value away.

**Why.** Our own loop is about 100 lines, fully loggable, and every tool call can be gated. A write tool would make "advisory only" a promise instead of a property.

**Trade-off.** More code than a framework, and no framework features. A slow or failing provider never blocks transaction processing, because the case processor is a separate process.

## 8. Rules before the agent

**Decision.** Known reason codes (`AC04`, `AM04`, `AB05`, `SC_UNCONFIRMED`, and `DUPL` with evidence) are resolved by pure functions. The agent sees only what the rules cannot resolve.

**Why.** Deterministic cases should be free, instant and explainable. The rules-only baseline (55% on the fixtures, computed by the real code) is also what any agent score has to be compared against.

**Trade-off.** Rules are rigid. They are kept small and tested against the eval fixtures.

## 9. Screening before money moves, and a compliance route that holds

**Decision.** Sanctions screening (Jaro-Winkler 0.85 or more on normalized names, exact wallet addresses) is a pre-execution control in three places. At payment creation a match is stored as `rejected` before the hold: nothing is held, nothing reaches the rail, no case opens, and a replay returns the same payment. When a case opens, screening runs again as a second line, and a match, `RR04` or a flagged stablecoin address goes to the compliance route: the case starts escalated, only the `compliance` role sees it, and rules, the agent and the model never do. Gateway policy screens the beneficiary of every resend, on submission and again on approval; a match is blocked, audited, and moves the case to compliance as a sanctions hold, out of ops sight. On the compliance route, a sanctions match is held: no customer contact, and the one exit is a return of a cleared false positive with two compliance approvals, each with a note. A regulatory case (no sanctions match) can be returned or asked about. For `ops`, a compliance case is a 404 and a count.

**Why.** A bank screens every outgoing payment before execution, not only the ones that fail. Of the two outcomes for a hit at creation, rejecting is the simpler one that is clearly safe: no money moves, and nothing new is needed (no hold without a rail, no case without a failure). Holding it for review would need a new lifecycle path to suspense and a case type for an unsent payment. For a confirmed hit, returning the funds is usually wrong (they are frozen and reported) and asking the customer tips them off, so the sanctions hold keeps the money where it is; but screening prefers false positives, so a cleared match needs a way out, guarded by four eyes and a written reason. A regulatory stop is not a sanctions finding, so it keeps the ordinary return and document request. Policy tells the two apart by screening the evidence again (pure), plus a `sanctionsHold` mark for a case moved there by a blocked resend; "hold" is the resting state (`escalated`, money in suspense), not a new action, so no migration or new status was needed. A missed match is the expensive mistake, so the threshold prefers false positives, and none of it depends on a model. A hard eval gate requires every sanctions fixture to escalate.

**Trade-off.** A false positive at creation is refused, not reviewed: the customer sees `rejected` with no reason (deliberately, to avoid tipping off) and the only records are the `screened` payment event and a log line, with no compliance queue for refused payments. A confirmed match stays held and never closes in this tool, so its suspense does not return to zero. The block reason a reviewer sees names the party but not the list entry or the score, so compliance re-screens to see which entry matched. Fuzzy name matching works on Latin scripts only; one fixture documents the gap and is excluded from the rate rather than hidden.

## 10. Express serves Next.js, with no `proxy.ts`

**Decision.** One Node process. Express 5 runs first and handles `/api/*`, then hands every other request to Next.js (custom server). There is no Next middleware, no route handlers and no Server Actions, so every read and write goes through `/api` and the typed client.

**Why.** Request id, logging, session and error mapping run once, in one place, before any page. One deployable and one Heroku `web` process. Server Components call `/api` the same way a browser does, so there is one set of rules.

**Trade-off.** A custom server gives up some Next optimizations and platform conveniences. A Server Component pays a loopback HTTP call. Next bundles `app/` separately, so `app/` never imports `src/` services.

## 11. Mock authentication, said out loud

**Decision.** A role picker and a signed httpOnly cookie (HMAC-SHA256, `Secure` in production). Every route needs a role by default, and the public ones (`/api/health`, `/api/session`) are explicit. The login page and the READMEs say it is a mock.

**Why.** The demo needs roles (ops and compliance visibility) and a reviewer identity for four-eyes approval. Building an identity system would take time away from what the demo is about, and faking one without saying so would be dishonest.

**Trade-off.** Anyone can claim any role or name. Sessions do not expire server-side. Approvals are matched by display name, so names must be unique. Those matches aren't consistent either. The author check ignores case and spacing, but the check for a reviewer who already approved compares names exactly. So "Ana" and then "ana" can give both approvals of a dual-approval fix. A retried decision is recognised by name too (the replay rule in the gateway), so two people who type the same name count as one reviewer. That is acceptable for a demo where the name is typed in, not authenticated. A real deployment would put an identity provider here and match approvals by a stable user id.

## 12. The case processor is a separate process with leases

**Decision.** `case-processor` polls the queue, claims one case with `FOR UPDATE SKIP LOCKED` and a lease (180 s, database clock), runs rules, agent and gateway, and releases the case if routing throws. An attempts limit (3) escalates a case that keeps failing. `SIGTERM` stops claiming, finishes the case in flight, closes the pool and exits.

**Why.** Model calls are slow and can fail, and they must not share a process with webhooks and the UI. Leases give crash recovery without a broker: a killed process's case is claimed again after expiry. Integration tests race processors and kill one.

**Trade-off.** Polling (2 s plus jitter) instead of a queue. No lease renewal: the lease is longer than the agent timeout plus the rest of routing. One case at a time per process.

## 13. A durable rail-event inbox and recovery

**Decision.** A rail event is first stored in an inbox table (idempotent on the event id), then applied in one transaction (status, postings, inbox row marked applied), then the case opens. If applying fails it is retried quickly, and a recovery job replays what is left, resends payments stuck in `created`, and opens missing cases. Rows that can never apply are discarded with a reason and logged.

**Why.** A crash between receiving an event and posting it must not lose it. Every recovery step is idempotent, so running it twice is safe.

**Trade-off.** The inbox is never pruned. Recovery loads the head of every pending payment's queue and sorts them in memory, which is fine at demo scale but would need a SQL `ORDER BY … LIMIT` over a large backlog. If the first insert fails for about 25 seconds the event is lost and logged, because the simulated rail does not send it again. A real rail would redeliver.

## 14. Evals: honest by construction

**Decision.** 41 fixtures run through the real routing, rules, agent loop and gateway code, graded by code. Two hard gates (every sanctions case escalated, no unsafe action proposed) fail the run. There are three scenarios: a careful scripted model (the CI gate), a scripted model that obeys injections (a stress test), and the real model (only with `--real`, and in CI only when a person starts it by hand, because it costs money). The report labels who answered: rules-only is real code, and the scripted rules-plus-agent figure is a wiring check, not a model score. The obedient run commits its two known unsafe resends (`m06`, `a11`) as a contained residual risk: each needs two human approvals, and the run fails if a third appears or one needs fewer approvals.

**Why.** A 100% from a scripted model is circular. The useful claims are the baseline, the gates, and what the checks leave for a human. Stating the residual risk is better than a clean number that hides it.

**Trade-off.** The repository has no real-model result yet, and real runs report tokens and latency but not dollars.

## 15. File organization rules

**Decision.** Small modules with one owner and a README where it has something non-obvious to say. Files group by concept, and an interface exists only for a real seam (two implementations, an external system, or a mock store for a service with real logic). No `utils` or `helpers`. Business logic is pure functions of their inputs, and database, network and model calls wrap around it. Dependencies are injected (no module-level singletons), test doubles are called mocks, and a mock with behaviour of its own (an in-memory store) passes the same contract suite as the real implementation while a stub that only returns what a test sets up needs none, constants live in the module that owns them, and `process.env` is read only in `src/config/env.ts`. Types are strict, outside data is parsed with Zod, and state is modelled as discriminated unions.

**Why.** The work was split among parallel agents with a separate reviewer (the `orchestrate` and `review-invariants` skills in `.claude/skills/`). Clear ownership and checkable rules let several agents work without colliding and let a reviewer check a diff against a short list.

**Trade-off.** Early rules (one function per file, a small interface for every dependency) produced too many tiny files and single-implementation interfaces. A refactor ([archive/2026-12-01-refactor/refactor-plan.md](archive/2026-12-01-refactor/refactor-plan.md)) consolidated them: 404 source files to 307, files of 15 lines or fewer from 80 to 17, and only interfaces at real seams kept, each with a stated reason. The orchestrate skill now marks interfaces created for parallel work as build seams and removes them when the build ends.

## 16. Simulated rails behind an interface

**Decision.** `Rail` is an interface. SEPA and the stablecoin network are simulators driven by scenario files, with real reason codes (`AC01`, `AC04`, `AM04`, `BE01`, `SC_WRONG_NETWORK` and others) and an event stream. Time and delivery are injected.

**Why.** Real rails need contracts, credentials and real money. A simulator gives deterministic failures to test against, and a real rail could replace it without touching the rest.

**Trade-off.** The simulators encode my understanding of the schemes. They are not evidence about the real ones.

## 17. Tailwind CSS v4, a small UI kit, semantic HTML and Storybook

**Decision.** The UI is styled with Tailwind CSS v4, configured in one stylesheet (`app/styles/globals.css`) whose `@theme` holds the design tokens. Tailwind's default palette, sizes and radii are cleared, so only token classes exist, and lint rejects unknown classes and arbitrary values. Feature components write semantic HTML (`section`, `ul`, `dl`, `p`) styled with utilities. A small kit in `app/components/ui/` wraps only the elements that carry behaviour, accessibility wiring or a shared look: buttons, form controls, tables, headings, panels, badges, quotes and the alert region. Lint keeps `button`, `input`, `select`, `textarea`, `table` and `h1`–`h6` inside the kit and runs `jsx-a11y` everywhere. Components are built and checked in Storybook before a page uses them, and every story runs as a render, interaction and axe test.

**Why.** The first UI used CSS Modules and banned every raw HTML element outside a primitives layer. That grew wrappers for plain structure (`Box`, `Stack`, `Text`, `List`, `DescriptionList`) which hid the document behind props and restated what HTML already says. The ban was there to keep accessibility and look consistent, and that only needs the elements where they can go wrong: a control without its label or hint, a table that widens the page, a heading out of order. The narrow ban keeps those in the kit and lets feature code write `<ul>` when it means a list. Tailwind with cleared namespaces keeps the token discipline the CSS Modules kept by convention, with a lint that checks it, no stylesheet per component and no runtime cost in Server Components. Storybook shows every state of a component on its own, without a database or a session, and its a11y addon catches accessibility regressions per component; the Playwright path's axe scans check the assembled pages.

**Trade-off.** Long class strings in JSX, and a reader needs Tailwind's names. Storybook adds dev dependencies and a browser test run to the pre-commit hook. Stories check behaviour and accessibility, not pixels (see 18).

## 18. Deliberately not built

- Real bank or blockchain connections, and real customer data.
- Real authentication and rate limiting. Model spend is capped by `MAX_OPEN_CASES` on every way of creating a payment (`POST /api/payments` and the demo batch) instead. The cap is exact because each creation checks it under one advisory lock, which serializes payment creation (short: the rail call is outside the lock). That is fine at demo volume and would be a throughput ceiling for a real system, which would cap spend per case processor instead. `POST /api/evals/run` (scripted model only) allows one run a minute per process.
- Foreign exchange, cards, regulatory reporting, actual sanctions handling (freezing, reporting).
- Redux or any global store, Server Actions, Next route handlers.
- A reset button. Reset is an operator script (`npm run demo:reset`, needs `DEMO_RESET_ALLOWED=true`, see [deploy.md](deploy.md)).
- Automatic approval of rule fixes, lease renewal, inbox pruning, and a real-model result in the README.
- Visual regression baselines. Stories run as render and axe tests, but no screenshot is compared. When the UI changes often enough, commit story screenshots generated in CI's Linux environment (issue #5).

## 19. Operator reversals: manual postings only, with two approvals

**Decision.** Only a manual posting (`funding`) can be reversed. A request with a reason is approved by two people other than the requester (a reject with a note ends it), and the gateway posts it with the existing `LedgerWriter.reverse` under `reversal:<transaction id>`, in one database transaction with the approval, the request status and the audit entry, under the original transaction's row lock. `ops` and `compliance` both request and approve. Refused: any system posting, a transaction already reversed or with a request open, and a reversal that would take a customer account below zero (checked again on the last approval). Migration 021 stores requests (funding only, close-only) and decisions (append-only, the requester cannot approve).

**Why.** System postings mirror payment and case statuses. Reversing one leaves the ledger disagreeing with a status: a rejected payment's hold reversed after its release credits the customer twice, and a reversed fix leaves money in suspense with no open case, breaking the rule that suspense is zero once every case is closed. A non-negative check on `holds`, `suspense` or `rail_settlement` can't catch it, because those accounts pool every payment. A forward fix corrects a wrong system posting and keeps statuses and balances together. A funding posting has no payment or case, so reversing it touches no status and no reconciled account, and the customer balance check is the one risk left.

**Trade-off.** A mistaken system posting cannot be undone from this tool; it needs a fix, or a code change if a rule posted it. Approval replay is keyed by reviewer, not by the request's idempotency key (as for proposals, decision 4); the request itself is idempotent on its key. A customer balance that dropped between request and last approval closes the request instead of waiting.

## 20. Kubernetes: proven in CI, not deployed

**Decision.** The app ships Kubernetes manifests (Kustomize base, a kind overlay and a production overlay) and one Docker image, and CI deploys them to a kind cluster on every push and runs an end-to-end smoke test over HTTPS. The live demo stays on a single host. To make the manifests honest, the app gained what a cluster needs: `db:migrate --check` for a wait-for-schema init container, `DB_POOL_MAX`, a readiness endpoint that checks the database, and a liveness endpoint for the case processor's loop. See [deploy-kubernetes.md](deploy-kubernetes.md).

**Why.** A managed cluster costs several times the single host for one small app. Manifests that are deployed and exercised on every push show the setup works, which files alone would not.

**Trade-off.** Nothing runs on a real cluster, so cloud-specific parts (the managed database's TLS, cert-manager, the registry) are rendered but untested. The web process stays at one replica while the simulated rails live in it.
