# gateway/reversals

Undoes a mistaken manual posting: a `funding` opening balance on the wrong account or amount. An operator flow on the ledger page (`ReversalDeskService`):

1. **Request.** An `ops` or `compliance` user names a `funding` posting and a reason (required).
2. **Approve.** Two people other than the requester approve (`REVERSAL_APPROVALS_REQUIRED`); one rejection with a note closes it. The requester may reject (withdraw), never approve. A repeated decision returns the request as it stands and writes nothing.
3. **Post.** The second approval posts the opposite entries (`LedgerWriter.reverse`, key `reversal:<transaction id>`) in the same database transaction as the approval, the `posted` status and the audit entry, under a lock on the original transaction. Concurrent approvals post once.

**Only manual postings are reversible.** Every system posting (hold, release, settle, fail, return, fixes, reversals) tracks a payment or case status, and reversing one would make ledger and status disagree: a reversed hold after a release credits the customer twice; a reversed fix puts money in suspense with no open case. Balance checks can't catch it because system accounts pool every payment. A wrong system posting gets a forward fix. The gateway refuses such a request and the database refuses to store it (migration 021).

Refused, and audited as `blocked`:

| Refusal | Why |
|---|---|
| Not a manual posting (`not_manual_posting`), or a reversal (`reversal_of_reversal`) | See above |
| Already reversed, or a request already open | One reversal per transaction, one request at a time |
| A customer account would go below zero | The customer may have spent the funding. Checked under the account locks at request and again on the last approval; failing then closes it as rejected (`reversal_invalidated`), nothing posted |
| The requester approving | Four eyes besides the requester (403) |

A funding posting has no payment or case, so a reversal changes no status and no reconciled account. Were a compliance case's posting reversible, it would be `compliance` only and a 404 for `ops`; with funding only, that rule is a safeguard.

[Open full size ↗](https://edubrovsky86.github.io/payment_ops_agent/reversal-status.html)

```mermaid
stateDiagram-v2
  state "Reversal requested" as requested
  requested --> open: rules allow it
  open --> open: first approval
  open --> posted: second approval, reversal posted
  open --> rejected: an approver or the requester rejects with a note
  open --> rejected: rules no longer allow it on the last approval
```

The approval count is `REVERSAL_APPROVALS_REQUIRED` (2, neither the requester): a reversal moves money outside every fix policy (no amount limit, no case), so it gets the strictest review. Change it in `reversalPolicy.ts` too.
