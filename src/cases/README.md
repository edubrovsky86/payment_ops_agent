# cases

The queue of failed payments waiting for a fix. A case holds its evidence, a route (`rules`, `agent` or `compliance`) and a status.

- **One case per payment**, safe under parallel opens, and only a failed or returned payment opens one.
- **The route is set at creation**: a compliance case starts `escalated`, any other `new`. It changes at most once later: the gateway moves a case to `compliance` when a proposed resend matches sanctions screening.
- **Claiming** uses `FOR UPDATE SKIP LOCKED` and takes over a case whose lease expired (by the database clock). `attempts` counts claims since the last human or customer step.
- **A stale writer loses.** Every transition is conditional and returns `false` when the status moved on.
- **Every status change** writes an append-only audit entry in the same transaction.
- **A customer reply** moves `awaiting_info` to `new`; from any other status it is a `ConflictError`.
- **`priorPayments`** holds the debited account's most recent payments plus every settled payment to the same creditor account, so the window can't fool the new-beneficiary rule.

## Statuses

| Status | Meaning |
|---|---|
| `new` | Created (or the customer replied), waiting for a case processor |
| `processing` | Claimed by a case processor, which holds a lease |
| `needs_review` | An open proposal waits for approval |
| `awaiting_info` | An approved `request_info` went out; waiting for the customer |
| `escalated` | No open proposal; a human creates the next one |
| `closed` | Fix posted. Terminal |

`approved`, `rejected` and `superseded` are proposal statuses.

## Transitions

Drawn from `ALLOWED_TRANSITIONS`.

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
  needs_review --> escalated: reviewer rejects, policy blocks it on approval, or the tokens no longer resolve
  escalated --> needs_review: reviewer proposes a fix
  awaiting_info --> new: customer replies
```

