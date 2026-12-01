# cases
The case queue: failed payments waiting for a fix. A case holds an `EvidenceBundle` (the payment, its events, the debited account, earlier payments), a route (`rules`, `agent` or `compliance`) and a status. Cases are created when a payment fails and are worked by the case processor, the gateway and reviewers.

Concepts:
- **Status and transitions.** `CaseStatus` and the transition table below (`caseTransitions.ts`). An invalid transition throws `InvalidCaseTransitionError`.
- **Drafting.** `draftCase` is pure: it builds the evidence from what the payments tables hold and decides the route with an injected `RouteDecider` (the server passes `decideRoute` from `rules`, so this module does not import `rules`). A compliance case starts `escalated`, every other case `new`.
- **Claiming.** `CaseRepository.claimNext` takes one case with `FOR UPDATE SKIP LOCKED`, counts an attempt and takes over a case whose lease expired (the database clock decides). `attempts` counts claims since the last human or customer step. `transition` is a conditional update that returns `false` for a stale writer. `CASE_LEASE_MS` and `MAX_ATTEMPTS` are in `caseStore.ts`, with the store interface and its record and change types.
- **Contracts.** `CaseStore` (the queue, implemented by `CaseRepository`), `CaseRouter` (routes one claimed case), `FixAction` (also stored in `audit_log.action`). `CaseOpener` is declared by `payments`, which needs it; `CaseOpenerRepository` implements it and passes the shared `describeCaseOpenerContract` suite. The audit log and customer replies have one implementation each, so their consumers use `AuditLogRepository` and `CustomerReplyRepository` directly.
- **Audit log.** Append-only; every status change writes an entry in the same transaction.

Rules enforced: one case per payment (unique `payment_id`, safe under parallel opens); only a failed payment can open a case; a customer reply moves `awaiting_info` to `new`, any other status is a `ConflictError`. `priorPayments` in the evidence holds the most recent payments of the debited account plus every settled payment to the same creditor account, so the new-beneficiary rule is not fooled by the window. Repositories built on a transaction join it.

## Statuses and transitions

| Status | Meaning |
|---|---|
| `new` | Case created (or the customer replied), waiting for a case processor |
| `processing` | A case processor has claimed it (it holds a lease) |
| `needs_review` | An open proposal from rules, the agent or a human is waiting for approval |
| `awaiting_info` | An approved `request_info` went out. Waiting for the customer's reply |
| `escalated` | No open proposal. A human creates the next one |
| `closed` | Fix posted. Terminal |

`approved`, `rejected` and `superseded` are proposal statuses, not case statuses. Overview counts cases by the six statuses above. A compliance case is created directly in `escalated` (creation, not a transition), and `attempts` counts claims since the last human or customer step.

Transitions (a pure state machine in `caseTransitions.ts`; each change is a conditional `UPDATE`):

| From | To | When |
|---|---|---|
| `new` | `processing` | A case processor claims it. A `processing` case whose lease expired can be claimed again (`attempts` + 1) |
| `processing` | `needs_review` | A rule or the agent produced a valid proposal |
| `processing` | `escalated` | Sanctions near-match (route set to `compliance`), the agent proposed `escalate`, the agent failed or timed out, or `attempts` exceeded `MAX_ATTEMPTS` |
| `needs_review` | `needs_review` | An approval was recorded but more are required ("1 of 2"), or a reviewer edited the proposal (the edit is a new `human` proposal that supersedes the old one, and approvals start again) |
| `needs_review` | `closed` | The last required approval of a `return_to_sender` or `resend_corrected`: the gateway posts the entries, marks the proposal `approved` and closes the case in one database transaction |
| `needs_review` | `awaiting_info` | The last required approval of a `request_info`. Nothing is posted |
| `needs_review` | `escalated` | A reviewer rejected the proposal, with a note |
| `escalated` | `needs_review` | A reviewer picked an allowed action, which creates a `human` proposal |
| `awaiting_info` | `new` | The customer's reply is recorded (in the demo, a scenario event). The case runs again with the reply in its evidence |

Case views for the UI live in `gateway`, because they read proposals and approvals. `CaseRoutingService` lives in `case-processor`. Migration `db/migrations/005_cases.sql` creates `cases`, `proposals`, `approvals` and `audit_log`. Integration tests: `tests/integration/cases`.

Depends on: contract, db, errors, payments, types.
