# cases
The case queue: failed payments waiting for a fix. A case holds an `EvidenceBundle` (the payment, its events, the debited account, earlier payments), a route (`rules`, `agent` or `compliance`) and a status. Cases are created when a payment fails and are worked by the case processor, the gateway and reviewers.

Concepts:
- **Status and transitions.** `CaseStatus` and the transition table of docs/plan.md (`caseTransitions.ts`). An invalid transition throws `InvalidCaseTransitionError`.
- **Drafting.** `draftCase` is pure: it builds the evidence from what the payments tables hold and decides the route with an injected `RouteDecider` (the server passes `decideRoute` from `rules`, so this module does not import `rules`). A compliance case starts `escalated`, every other case `new`.
- **Claiming.** `CaseRepository.claimNext` takes one case with `FOR UPDATE SKIP LOCKED`, counts an attempt and takes over a case whose lease expired (the database clock decides). `attempts` counts claims since the last human or customer step. `transition` is a conditional update that returns `false` for a stale writer. `CASE_LEASE_MS` and `MAX_ATTEMPTS` are in `caseLimits.ts`.
- **Contracts.** `CaseRouter` (routes one claimed case), `AuditLogWriter`, `FixAction` (also stored in `audit_log.action`). `CaseOpener` is declared by `payments`, which needs it; `CaseOpenerRepository` implements it.
- **Audit log.** Append-only; every status change writes an entry in the same transaction.

Rules enforced: one case per payment (unique `payment_id`, safe under parallel opens); only a failed payment can open a case; a customer reply moves `awaiting_info` to `new`, any other status is a `ConflictError`. `priorPayments` in the evidence holds the most recent payments of the debited account plus every settled payment to the same creditor account, so the new-beneficiary rule is not fooled by the window. Repositories built on a transaction join it.

Case views for the UI live in `gateway`, because they read proposals and approvals. `CaseRoutingService` lives in `case-processor`. Migration `db/migrations/005_cases.sql` creates `cases`, `proposals`, `approvals` and `audit_log`. Integration tests: `tests/integration/cases`.

Depends on: db, errors, money, payments, rails, types.
