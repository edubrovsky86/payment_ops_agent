# gateway

The only code that turns a proposal into ledger entries. Rules, the agent and reviewers submit through it; policy decides, humans approve, then money moves.

Two flows, each a folder whose entry point ends in `Service.ts`: `proposals/` (submit, approve, reject, and carry out the fix) and `reversals/`. The top level holds what the flows share with each other or with other modules: `policy`, proposal authors, outcomes and detokenization.

- **Pure decisions, thin orchestration.** Policy, approval counts and the fix plan are pure; the orchestration only locks, reads and writes, so a new rule goes into the decisions. The dry run and the posting share the fix plan, so they match.
- **One lock per case.** Every call is one transaction under `SELECT ... FOR UPDATE` on the case row.
- **Tokens only where they belong.** Agent proposals are stored with their tokens, allowed only in `creditorName` and `creditorAccount`. A token that is unknown, misplaced or no longer resolves blocks the proposal and escalates the case.
- **Identity is the display name**, so mock-auth names must be unique.

## Submit and decide

- **Submit:** blocked is audited and escalates the case; allowed supersedes any open proposal and waits for review. Rules and the agent must hold the case's unexpired lease (else `LeaseLostError`); reviewers act on `needs_review` or `escalated` cases.
- **Approve and reject name the proposal the reviewer saw.** One no longer `open` gets a 409 ("review it again"). A repeated decision (a retry after a lost response) writes nothing.
- **Approve reruns policy**, so an approval never executes a fix policy now refuses (screening now matches, a limit). The author and the wrong role are refused and audited; one approval per reviewer.
- **The last approval carries out the fix** in the same transaction, under the ledger key `proposal:<id>:post`. A resend becomes a new `created` payment.
- **Reject** needs a note and escalates. Authors may reject their own proposal.

## Proposal status

An agent's `escalate` is never stored as a proposal: it is audited and escalates the case.

[Open full size ↗](https://edubrovsky86.github.io/payment_ops_agent/proposal-status.html)

```mermaid
stateDiagram-v2
  state "Proposal submitted" as submitted
  submitted --> open: allowed by policy
  open --> superseded: a newer proposal for the same case (an edit)
  open --> approved: last required approval, fix carried out
  open --> rejected: reviewer rejects, or its tokens no longer resolve
```

## Reversals

Reverses a manual (`funding`) posting (docs/domain.md, Reversals). Refused when the transaction is not a funding posting, is already reversed, has a request open, or would take a customer account below zero. Two people other than the requester approve; the second approval rechecks, then posts under `reversal:<transaction id>`.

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

## Policy

Runs on real values and allows a proposal with 0, 1 or 2 approvals, or blocks it. Checks, in order:

1. **Action allowed for the case.** `escalate` is agent-only. A sanctions match on the compliance route allows only `return_to_sender`; a regulatory case also `request_info`.
2. **Actor fits the route.** Rules only on `rules`, the agent only on `agent`, compliance cases only by `compliance` users.
3. **A resend carries no amount or currency.**
4. **Sanctions screening** of the resend's debtor and beneficiary. A match moves the case to the compliance route and escalates it; the reason names the party, not the list entry.
5. **Amount limits**, then the approval count.

- **Limits** are in major units of the payment currency, compared as `bigint` minor units, inclusive; each value's reason sits next to it.
- **Two approvals** for a return or resend at or above the dual-approval amount, a resend to a new beneficiary (no settled prior payment from the same account, currency, beneficiary and network), and releasing a sanctions match (each approval with a note). `request_info` has no amount limit and needs one approval.
