# payments

Creates payments, moves them through their lifecycle on rail events, and repairs what got stuck. Tables: `payments`, `rail_event_inbox`, `payment_events`, all behind `PaymentStore` (Postgres implementation in `store/`).

The top level is the model the flows and other modules share: `PaymentRecord`, `PaymentStore`, the errors, the lifecycle and the `CaseOpener` port. Each flow below is a folder whose entry point ends in `Service.ts`; `postings/` and `store/` are shared by the flows.

- **Creating a payment** (`creation/`) is idempotent on its key. One transaction screens both parties, checks the open-case budget and the balance, and posts the hold. A sanctions hit is stored as `rejected`, with no hold and no rail call. The rail is called after the commit: a refusal releases the hold, and a timeout leaves the payment `created` for recovery to resend.
- **The open-case budget** caps LLM spend: new payments are refused once `MAX_OPEN_CASES` cases are open. It is checked under an advisory lock, so two creations can't take the last place.
- **Rail events** (`rail-events/`) are stored in the inbox first, then applied in order, one transaction each. Delivery is at least once, so applying is idempotent. A failed or returned payment gets a case, opened after the commit.
- **Recovery** (`recovery/`) runs on the case processor's ticker: it resends stuck payments, replays inbox events and opens missing cases. Limit: the inbox is never pruned.
- **Postings** (`postings/`) are pure plans. System accounts are loaded before the transaction opens, so it never waits for a second connection.

## Lifecycle

Drawn from `paymentLifecycle.ts`. Any other step throws, and migration 020 rejects it in the database too.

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
