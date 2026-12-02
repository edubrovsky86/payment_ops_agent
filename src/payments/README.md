# payments
Payment creation, the lifecycle, the rail event handler and recovery. Owns the `Payment`, `PaymentEvent` and `PaymentStatus` schemas and the `CaseOpener` port (implemented by `cases`). Storage: `payments` (unique `idempotency_key`), `rail_event_inbox` (every rail event, stored before it is applied) and `payment_events` (keyed by the stable event id, so recording an event twice is a no-op).

- **Lifecycle:** a pure state machine per docs/domain.md (returns are SEPA-only). An invalid step throws a domain error.
- **Postings:** pure plans for hold, release, settle, fail and return, keyed by `LedgerKey`, posted by the poster. System accounts are loaded before a transaction opens, because a pool lookup inside one could wait for a connection that never frees up.
- **`PaymentService.createPayment`:** idempotent on `idempotencyKey` (a different request under the same key is a `ConflictError`). Validates the request, then in one transaction inserts the payment, screens both parties (a sanctions match is stored as `rejected` with a `screened` event: no hold, no rail call, no case, the same answer on a replay), checks the open-case budget, locks the paying account, checks the balance and posts the hold. Then `Rail.submit` with a timeout. A refusal releases the hold and marks the payment `rejected` with no case. If the rail throws or times out, the payment stays `created` with its hold, and a resend or recovery submits it again.
- **Open-case budget** (`openCaseBudget.ts`): the cap on LLM spend. A new payment is refused with a `ConflictError` once `MAX_OPEN_CASES` cases are `new` or `processing`, counting the payments that may still become a case; a replay of an existing key always passes. The check runs inside the creation transaction under a Postgres advisory lock (`lockAndCountOpenCases`), so concurrent creations cannot both take the last place. The count reads the `cases` table (read-only), the one place `payments` looks at cases. `assertRoomFor(keys)` lets a batch be refused up front when its new payments would not all fit.
- **`RailEventHandler`:** subscribes to the injected rails and handles the events of one payment in order. Each event is stored in the inbox first (durability starts there), then applied in one transaction: record the event and, if new, move the status and post. A failed or returned payment with no case then gets `CaseOpener.openCase`, after the commit and with a timeout. An event that can never be applied is discarded and logged once. Other failures are retried quickly and otherwise stay in the inbox for recovery. Rail delivery is at-least-once, so handling is idempotent.
- **`PaymentRecovery.recoverStuckPayments()`:** the guaranteed repair, run by the case processor's ticker. It resends payments stuck in `created`, replays pending inbox events (discarding ones that are malformed or stuck too long, with an error log as the ops-alert hook) and opens missing cases. Each step is independent and idempotent, work is capped and bounded in concurrency, and a run in progress makes the next call skip. Known demo limit: the inbox is never pruned.
- **Resends:** `ResendPaymentRepository` stores a resent payment inside the gateway's transaction and satisfies the gateway's port without importing it.
- **Storage seam:** `PaymentStore` abstracts storage, `PaymentRepository` is the SQL implementation (integration tests in `tests/integration/payments`), and unit tests use an in-memory mock store. Both pass the shared contract suite (`describePaymentStoreContract`).

Depends on: contract, db, errors, ledger, logger, rails, screening, types.

## Lifecycle

A payment's statuses and the triggers that move it, drawn from `paymentLifecycle.ts` (`nextStatus`) and the table in docs/domain.md. Any other step throws `InvalidPaymentTransitionError`, and migration 020 rejects it in the database too.

[Open full size ↗](https://edubrovsky86.github.io/payment_ops_agent/payment-status.html)

```mermaid
stateDiagram-v2
  state "Payment request" as request
  request --> created: screened clear, hold posted
  request --> rejected: screening hit, stored before any hold, no case
  created --> submitted: submit
  created --> rejected: refuse, the rail refused it (hold released, no case)
  submitted --> settled: settle
  submitted --> failed: fail (to suspense, case opened)
  settled --> returned: return, SEPA only (to suspense, case opened)
  failed --> resolved: resolve (fix approved)
  returned --> resolved: resolve (fix approved)
```
