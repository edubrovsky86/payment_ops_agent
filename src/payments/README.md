# payments

Creates payments, moves them through their lifecycle on rail events, and repairs what got stuck. Tables: `payments`, `rail_event_inbox`, `payment_events`, all behind `PaymentStore` (Postgres implementation in `store/`).

The top level is the model the flows and other modules share: `PaymentRecord`, `PaymentStore`, the errors, the lifecycle and the `CaseOpener` port. Each flow below is a folder whose entry point is a `.service.ts` file; `postings/` and `store/` are shared by the flows.

- **Creating a payment** (`creation/`) is idempotent on its key. One transaction screens both parties, checks the open-case budget and the balance, and posts the hold. A sanctions hit is stored as `rejected`, with no hold and no rail call. The rail is called after the commit: a refusal releases the hold, and a timeout leaves the payment `created` for recovery to resend.
- **The open-case budget** caps LLM spend on every creation path without rate limiting. `MAX_OPEN_CASES` is 50: creating a payment (`POST /api/payments` or "Load demo batch") gets 409 while that many cases are `new` or `processing`, counting non-final payments with no case yet. It is checked under an advisory lock in the creation transaction, so the cap is exact. A demo batch needs room for all its payments up front, though a concurrent creation can still stop it at the cap. Compliance cases start `escalated` and aren't counted. A replay of an existing idempotency key is never refused.
- **Rail events** (`rail-events/`) are stored in the inbox first, then applied in order, one transaction each. Delivery is at least once, so applying is idempotent. A failed or returned payment gets a case, opened after the commit.
- **Recovery** (`recovery/`) runs on the case processor's ticker: it resends stuck payments, replays inbox events and opens missing cases. Limit: the inbox is never pruned.
- **Postings** (`postings/`) are pure plans. System accounts are loaded before the transaction opens, so it never waits for a second connection.

## Lifecycle

| Status | Meaning |
|---|---|
| `created` | Instruction accepted, hold posted |
| `rejected` | Stopped before the rail: screening matched (no hold posted) or the rail refused it (missed SEPA Instant cut-off, invalid wallet address; hold released). No case |
| `submitted` | Sent to the rail |
| `settled` | Rail confirmed. Terminal unless returned |
| `failed` | Rail rejected (`pacs.002`). Money in suspense, case open |
| `returned` | SEPA only: settled, then returned (`pacs.004`). Money in suspense, case open |
| `resolved` | Case closed with a fix posted. Terminal |

Screening and a balance check run before the hold. A screening hit is stored directly as `rejected` (event `<id>:screened`) in the transaction that stores the payment; a balance failure stores nothing.

Drawn from `payment-lifecycle.ts`. Any other step throws, and migration 020 rejects it in the database too.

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
