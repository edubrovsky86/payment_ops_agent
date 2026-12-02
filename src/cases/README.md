# cases

The case queue: failed payments waiting for a fix. A case holds an `EvidenceBundle` (the payment, its events, the debited account, earlier payments), a route (`rules`, `agent` or `compliance`) and a status. Cases are created when a payment fails and worked by the case processor, the gateway and reviewers.

## Concepts

- **Status and transitions:** `CaseStatus` and the table below (`caseTransitions.ts`). An invalid transition throws `InvalidCaseTransitionError`.
- **Drafting:** `draftCase` is pure. It builds the evidence from the payments tables and decides the route with an injected `RouteDecider` (the server passes `rules`' `decideRoute`, so this module doesn't import `rules`). A compliance case starts `escalated`, any other `new`. The route changes once at most later: the gateway moves a case to `compliance` when a proposed resend matches sanctions screening (`CaseRepository.reroute`, under its lock on the case row).
- **Claiming:** `CaseRepository.claimNext` takes one case with `FOR UPDATE SKIP LOCKED`, counts an attempt, and takes over a case whose lease expired (by the database clock). `attempts` counts claims since the last human or customer step. `transition` is a conditional update that returns `false` to a stale writer. `CASE_LEASE_MS` and `MAX_ATTEMPTS` are in `caseStore.ts`.
- **Contracts:** `CaseStore` (the queue, implemented by `CaseRepository`), `CaseRouter` (routes one claimed case), `FixAction` (also stored in `audit_log.action`). `CaseOpener` is declared by `payments`; `CaseOpenerRepository` implements it and passes `describeCaseOpenerContract`. The audit log and customer replies have one implementation each and are used directly.
- **Audit log:** append-only; every status change writes an entry in the same transaction.

## Rules

- One case per payment (unique `payment_id`, safe under parallel opens), and only a failed payment opens one.
- A customer reply moves `awaiting_info` to `new`; from any other status it is a `ConflictError`.
- The evidence's `priorPayments` holds the debited account's most recent payments plus every settled payment to the same creditor account, so the window can't fool the new-beneficiary rule.
- Repositories built on a transaction join it.

## Statuses

| Status | Meaning |
|---|---|
| `new` | Created (or the customer replied), waiting for a case processor |
| `processing` | Claimed by a case processor, which holds a lease |
| `needs_review` | An open proposal waits for approval |
| `awaiting_info` | An approved `request_info` went out; waiting for the customer |
| `escalated` | No open proposal; a human creates the next one |
| `closed` | Fix posted. Terminal |

`approved`, `rejected` and `superseded` are proposal statuses. A compliance case is created directly in `escalated` (creation, not a transition).

## Transitions

Each change is a conditional `UPDATE`.

Drawn from `ALLOWED_TRANSITIONS` in `caseTransitions.ts`; the table below says when each one happens.

[Open full size ↗](https://edubrovsky86.github.io/payment_ops_agent/case-status.html)

```mermaid
stateDiagram-v2
  state "Payment failed or returned" as payment
  payment --> new: rules or agent route
  payment --> escalated: compliance route
  new --> processing: claimed by a case processor
  processing --> processing: lease expired, claimed again
  processing --> needs_review: valid proposal
  processing --> escalated: sanctions match, agent escalates or fails, attempts used up
  needs_review --> needs_review: one of two approvals, or an edit
  needs_review --> closed: last approval, fix posted
  needs_review --> awaiting_info: last approval of request_info
  needs_review --> escalated: reviewer rejects, or the tokens no longer resolve
  escalated --> needs_review: reviewer proposes a fix
  awaiting_info --> new: customer replies
```

| From | To | When |
|---|---|---|
| `new` | `processing` | A case processor claims it. An expired lease can be claimed again (`attempts` + 1) |
| `processing` | `needs_review` | A rule or the agent produced a valid proposal |
| `processing` | `escalated` | Sanctions near-match (route set to `compliance`), the agent proposed `escalate`, failed or timed out, or `attempts` exceeded `MAX_ATTEMPTS` |
| `needs_review` | `needs_review` | An approval was recorded but more are required ("1 of 2"), or a reviewer edited the proposal (a new `human` proposal supersedes it and approvals start again) |
| `needs_review` | `closed` | Last required approval of a `return_to_sender` or `resend_corrected`: the gateway posts, marks the proposal `approved` and closes the case in one transaction |
| `needs_review` | `awaiting_info` | Last required approval of a `request_info`. Nothing is posted |
| `needs_review` | `escalated` | A reviewer rejected the proposal, with a note, or the gateway found that its tokens no longer resolve |
| `escalated` | `needs_review` | A reviewer picked an allowed action, creating a `human` proposal |
| `awaiting_info` | `new` | The customer's reply is recorded (in the demo, a scenario event). The case runs again with the reply in its evidence |

Elsewhere: case views (`CaseViewRepository`) in `server`, `CaseRoutingService` in `case-processor`. Migration `db/migrations/005_cases.sql` creates `cases`, `proposals`, `approvals` and `audit_log`. Integration tests: `tests/integration/cases`. Depends on: contract, db, errors, payments, types.
