# Decisions

The key decisions, why, and what they cost. Domain rules: [domain.md](domain.md). Original build plan: [archive/2026-11-30-initial-build/plan.md](archive/2026-11-30-initial-build/plan.md).

## 1. Money is `bigint` minor units with a per-currency scale

**Decision.** Amounts are `bigint` counts of the smallest unit (branded `MinorUnits`), always with their currency: EUR scale 2, USDC scale 6. JSON carries decimal strings. No decimal library.

**Why.** Floats lose cents, and assuming two decimals breaks a six-decimal stablecoin.

**Trade-off.** Formatting and string encoding at every edge. An 18-decimal token would need `numeric(78,0)` ([domain.md](domain.md), Currencies).

## 2. Balances are derived, never stored

**Decision.** A balance is `SUM(entries)`.

**Why.** A stored balance can drift from the entries.

**Trade-off.** Reads grow with the ledger; a real system would add derived, verified checkpoints.

## 3. The ledger is append-only, and SQL enforces it

**Decision.** Triggers reject `UPDATE`, `DELETE` and `TRUNCATE` on ledger tables. A correction is a reversing transaction linked to the original, at most one per transaction. At commit the database checks that each transaction balances and has one currency.

**Why.** Correctness shouldn't depend on every code path, or a prompt, being careful.

**Trade-off.** A demo reset needs a fresh database or a dropped schema ([deploy.md](deploy.md)).

## 4. Double-entry and mandatory idempotency keys

**Decision.** Every transaction has at least two entries summing to zero per currency. Every money-moving mutation carries a key unique in the database (e.g. `proposal:<id>:post`). The same request replayed returns the original; a different one is a conflict.

**Why.** A retry must never move money twice.

**Trade-off.** Callers create and keep keys. Case actions (approve, reject) take a key but are guarded by status, so a replay gets 409, not the original result.

## 5. The gateway is the only writer, and a human approves every fix

**Decision.** Rules and the agent only propose. The gateway runs policy (action allow-list; limits of 100,000 for returns and 25,000 for resends; two approvals from 10,000 and for a new beneficiary; compliance cases limited by why they are there), shows a dry run, and posts after the required approvals. A human proposal's author can't approve it. Rule fixes need approval too.

**Why.** Neither an LLM nor a buggy rule should move money. One write path is easy to review and test.

**Trade-off.** Throughput is bounded by people. Auto-approving rule fixes would be a policy change, left out on purpose.

## 6. Pseudonymization with tokens

**Decision.** Before prompting, identifiers (names, IBANs, wallet addresses, emails, card numbers, free-text hits) become tokens such as `[IBAN:creditor]`. Tools resolve tokens on the server and tokenize their results. The gateway maps a proposal's tokens back only in fields where one belongs (`creditorName`, `creditorAccount`).

**Protects.** Raw identifiers never leave the server. An unknown or misplaced token blocks the proposal, so the model can't invent an account. Customer text written like a token is defused.

**Accepted limits.** Best effort: odd email forms, abbreviated addresses, names transliterated from other scripts, third-party names not in the case and spaced-out letters can pass. Over-redaction is accepted: long digit runs and words of a known name are redacted, and a name next to a word of the creditor's name becomes a field token, so the model asks instead of correcting it. Reasoning text keeps its tokens.

**Trade-off.** Less context costs some correct fixes. Sending real banking data to the provider is not acceptable.

## 7. The agent is a read-only tool user with token discipline

**Decision.** Five read-only tools (`compare_names`, `validate_iban`, `check_chain_tx`, `lookup_prior_payments`, `get_payment_events`); a test checks none writes. Our own loop on the plain Anthropic SDK: at most 8 calls, one 60 s timeout, a Zod-validated answer, and any failure becomes `escalate`. Each call logs prompt version, model, latency and tokens. A resend may change only what its reason code names (account for `AC01`, name for `BE01`, network for a wrong-network failure).

**Model.** Claude Haiku 5.5 by default (`LLM_AGENT_MODEL`): strict tools, adaptive thinking and an effort setting at about a twentieth of Sonnet 5.5's price, for a narrow task. The real-model evals decide whether it suffices.

**Why.** A ~100-line loop is fully loggable and gates every tool call. A write tool would make "advisory only" a promise instead of a property.

**Trade-off.** More code than a framework, none of its features.

## 8. Rules before the agent

**Decision.** Pure functions resolve known reason codes (`AC04`, `AM04`, `AB05`, `SC_UNCONFIRMED`, `DUPL` with evidence). The agent gets only the rest.

**Why.** Deterministic cases should be free, instant and explainable. The rules-only baseline (55% of fixtures) is what an agent score is compared against.

**Trade-off.** Rules are rigid, so they stay small and are tested against the eval fixtures.

## 9. Screening before money moves, and a compliance route that holds

**Decision.** Sanctions screening (Jaro-Winkler ≥ 0.85 on normalized names, exact wallet addresses) runs three times:

- **At payment creation**, a match is stored `rejected` before the hold: nothing held or sent, no case.
- **At case opening**, a match, `RR04` or a flagged stablecoin address sends the case to the compliance route: escalated, visible only to `compliance` (a 404 and a count for `ops`), never seen by rules or the model.
- **In gateway policy**, every resend's beneficiary is screened on submission and approval. A match is blocked, audited, and moves the case to compliance as a sanctions hold.

A sanctions hold allows no customer contact; its only exit is returning a cleared false positive with two compliance approvals, each with a note. A regulatory case (no match) can be returned or asked about.

**Why.** A bank screens every payment before execution. Rejecting at creation is safe and needs no new lifecycle. For a confirmed hit, returning funds is usually wrong (they are frozen and reported) and asking the customer tips them off; but screening prefers false positives, since a miss is the expensive mistake, so a cleared match needs a four-eyes exit. "Hold" is the resting state (`escalated`, money in suspense), marked `sanctionsHold`, so no new status. An eval gate requires every sanctions fixture to escalate.

**Trade-off.** A false positive at creation is refused, not reviewed; the customer sees `rejected` with no reason, and the only records are the `screened` event and a log line. A confirmed match never closes, so its suspense stays non-zero. The block reason names the party, not the list entry or score. Fuzzy matching covers Latin scripts only; one fixture documents the gap.

## 10. Express serves Next.js, with no `proxy.ts`

**Decision.** One Node process: Express 5 handles `/api/*` and hands the rest to Next.js (custom server). No Next middleware, route handlers or Server Actions.

**Why.** Request id, logging, session and error mapping run once, before any page, and Server Components call `/api` as a browser does.

**Trade-off.** Some Next optimizations are lost, and Server Components pay a loopback HTTP call.

## 11. Mock authentication, said out loud

**Decision.** A role picker and a signed httpOnly cookie (HMAC-SHA256, `Secure` in production). Every route needs a role unless explicitly public (`/api/health`, `/api/session`). The UI and READMEs say it is a mock.

**Why.** The demo needs roles and a reviewer identity for four-eyes approval, not an identity system.

**Trade-off.** Anyone can claim any role or name, and sessions don't expire server-side. Approvals match by display name, inconsistently: the author check ignores case and spacing, the already-approved check doesn't, so "Ana" then "ana" can give both approvals of a dual-approval fix. Two people typing the same name count as one reviewer. A real deployment needs an identity provider and stable user ids.

## 12. The case processor is a separate process with leases

**Decision.** `case-processor` polls, claims one case with `FOR UPDATE SKIP LOCKED` and a 180 s lease (database clock), and routes it. A case that fails 3 times escalates. `SIGTERM` finishes the case in flight and exits.

**Why.** Slow model calls must not share a process with webhooks and the UI, so a slow provider never blocks payments. Leases give crash recovery without a broker.

**Trade-off.** Polling (2 s plus jitter), no lease renewal (the lease outlasts the agent timeout), one case at a time per process.

## 13. A durable rail-event inbox and recovery

**Decision.** A rail event is stored in an inbox (idempotent on event id), then applied in one transaction, then the case opens. A recovery job replays unapplied events, resends payments stuck in `created` and opens missing cases. Events that can never apply are discarded with a logged reason.

**Why.** A crash between receiving and posting must not lose an event. Every step is idempotent.

**Trade-off.** The inbox is never pruned, and recovery sorts pending events in memory. If the first insert fails for about 25 seconds the event is lost (logged), because the simulated rail doesn't redeliver.

## 14. Evals: honest by construction

**Decision.** 41 fixtures run through the real routing, rules, agent loop and gateway, graded by code. Two hard gates: every sanctions case escalated, no unsafe action proposed. Three scenarios: a careful scripted model (the CI gate), a scripted model that obeys injections, and the real model (`--real`, or a manual CI run, since it costs money). Rules-only is real code; the scripted agent figure is a wiring check, not a model score. The obedient run's two known unsafe resends (`m06`, `a11`) are contained residual risk: each needs two human approvals, and the run fails if a third appears or one needs fewer.

**Why.** A 100% from a scripted model is circular; the baseline, the gates and the residual risk are the honest claims.

**Trade-off.** No real-model result yet, and real runs report tokens, not dollars.

## 15. File organization rules

**Decision.** Small modules with one owner. Files group by concept. Interfaces only at real seams (two implementations, an external system, or a mock store for a service with real logic). Pure logic, injected I/O. A mock with its own behaviour passes the real implementation's contract suite.

**Why.** Parallel agents and a separate reviewer (`orchestrate`, `review-invariants`) need clear ownership and checkable rules.

**Trade-off.** Early rules (one function per file, an interface per dependency) produced many tiny files and single-implementation interfaces. A refactor ([archive/2026-12-01-refactor/refactor-plan.md](archive/2026-12-01-refactor/refactor-plan.md)) took source files from 404 to 307 and files of 15 lines or fewer from 80 to 17. `orchestrate` now removes interfaces made only for parallel work.

## 16. Simulated rails behind an interface

**Decision.** `Rail` is an interface. SEPA and the stablecoin network are simulators driven by scenario files, with real reason codes and an event stream.

**Why.** Real rails need contracts, credentials and money. Simulators give deterministic failures, and a real rail can replace one.

**Trade-off.** The simulators encode our understanding of the schemes, not evidence about them.

## 17. Tailwind CSS v4, a small UI kit, semantic HTML and Storybook

**Decision.** Tailwind v4 with the design tokens in `@theme`; default palette, sizes and radii are cleared, and lint rejects other classes. Feature components write semantic HTML. A small kit in `app/components/ui/` wraps only elements with behaviour, accessibility wiring or a shared look, and lint keeps `button`, `input`, `select`, `textarea`, `table` and `h1`–`h6` inside it. Every component has Storybook stories that run as render, interaction and axe tests.

**Why.** The first UI banned every raw element outside a primitives layer and grew wrappers (`Box`, `Stack`, `Text`) that hid the document. Accessibility needs only the risky elements kept in a kit. Cleared namespaces make token discipline a lint check. Storybook tests each state without a database or session.

**Trade-off.** Long class strings. Storybook adds dev dependencies and a browser run to pre-commit. No pixel comparison (see 18).

## 18. Deliberately not built

- Real bank or blockchain connections, and real customer data.
- Real authentication and rate limiting. `MAX_OPEN_CASES` caps model spend on every way of creating a payment, exactly, under one advisory lock that serializes creation (the rail call is outside it): a throughput ceiling for a real system, which would cap spend per case processor. `POST /api/evals/run` (scripted only) allows one run a minute per process.
- Foreign exchange, cards, regulatory reporting, actual sanctions handling (freezing, reporting).
- Redux or a global store, Server Actions, Next route handlers.
- A reset button: reset is `npm run demo:reset` with `DEMO_RESET_ALLOWED=true` ([deploy.md](deploy.md)).
- Automatic approval of rule fixes, lease renewal, inbox pruning.
- Visual regression baselines (issue #5).

## 19. Operator reversals: manual postings only, with two approvals

**Decision.** Only a manual `funding` posting can be reversed. A request with a reason needs two approvals from people other than the requester (`ops` or `compliance`); a reject with a note ends it. The gateway posts the reversal under `reversal:<transaction id>`, in one transaction with the approval, request status and audit entry, holding the original's row lock. Refused: system postings, a transaction already reversed or with an open request, and a reversal taking a customer account below zero (rechecked on the last approval).

**Why.** System postings mirror payment and case statuses, so reversing one breaks that agreement: a rejected payment's hold reversed after release credits the customer twice. Pooled accounts (`holds`, `suspense`, `rail_settlement`) can't catch it with a balance check. A funding posting touches no status, so the customer balance is its only risk.

**Trade-off.** A wrong system posting needs a forward fix or a code change. Approval replay is keyed by reviewer, not idempotency key (as in §4). If the balance dropped before the last approval, the request closes.

## 20. Kubernetes: proven in CI, not deployed

**Decision.** Kustomize manifests (base, kind and production overlays) and one Docker image, deployed to a kind cluster and smoke-tested over HTTPS on every push. The live demo stays on a single host. The app gained a schema-wait check (`db:migrate --check`), `DB_POOL_MAX`, a database readiness endpoint and a case-processor liveness endpoint. See [deploy-kubernetes.md](deploy-kubernetes.md).

**Why.** A managed cluster costs several times the single host; manifests exercised on every push prove the setup.

**Trade-off.** Cloud-specific parts (managed database TLS, cert-manager, the registry) are untested. The web process stays at one replica while the simulated rails live in it.
