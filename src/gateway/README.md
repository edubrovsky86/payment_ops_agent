# gateway

The only code that turns a proposal into ledger entries. Rules, the agent and reviewers submit through it; policy decides, humans approve, then money moves.

## Concepts

- **`Gateway`**, implemented by `GatewayService` with one transaction per call: `submit` for rules, the agent and reviewers; `approve`, `reject` and `preview` for reviewers; `peek`, the read-only dry run. Callers depend on the interface so their unit tests can use `MockGateway`.
- **Decisions** (pure, unit-tested): `policy.ts`; `reversalPolicy.ts` (only funding postings are reversed, and by whom); `gatewayDecisions.ts` (what a submission leads to, whether a proposal can still be decided, whether a reviewer is refused, how many approvals are needed); `fixPlan.ts` (the entries, resent payment and case status of an approved fix). The dry run and the posting share `fixPlan`, so they match.
- **Orchestration** (`ProposalSubmission`, `ProposalDecisions`; integration-tested): lock the case row, read, call the decisions, write. They hold only guards (the lease, a reject note, already decided). A new rule goes into the decisions.
- **`Proposal`** and its stored values. `FixAction` lives in `cases` because the audit log stores it too.

## Rules

- **Submit:** lock the case, detokenize an agent proposal (an unknown or misplaced token is blocked), run policy. Blocked is audited and escalates a `processing` case. `escalate` moves the case to `escalated`. Allowed supersedes any open proposal and moves the case to `needs_review`. Rules and the agent need a `processing` case held by `lockedBy` with an unexpired lease, checked before the status, so a case taken over or moved on is a `LeaseLostError`; reviewers act on `needs_review` or `escalated`. Anything else is a `ConflictError` and writes nothing.
- **Approve and reject name the proposal the reviewer saw.** A proposal that is no longer `open` (an edit superseded it, or it was decided) is refused with `ProposalChangedError` (409, "review it again") and nothing changes, so a click never lands on a version the reviewer did not see. A proposal of another case is not found (404). A reviewer repeating the decision they already recorded (a retry after a lost response) gets `decisionReplayed` and nothing is written, so the first decision's note is kept and a new note on the repeat is not stored. The reviewer's note is stored on the approval and added to the audit reason.
- **Approve:** the proposal must be `open` and the case `needs_review`. Policy runs again first: a proposal it no longer allows (a resend whose beneficiary screening now matches, a limit) is invalidated like an unresolvable token, so an approval never executes a fix policy refuses; a sanctions match also holds the case for compliance. Releasing the funds of a sanctions match needs a note on each approval. The author and the wrong role are refused (audited as `approvalRefused`). One approval per reviewer. The last required approval carries out the fix in the same transaction: `return_to_sender` posts suspense to the customer; `resend_corrected` stores the new payment (`ResendPaymentRepository`, status `created`) and posts suspense to holds; `request_info` moves the case to `awaiting_info`. On the compliance route a sanctions match is held (only `return_to_sender`, two approvals) and a regulatory case allows `return_to_sender` and `request_info`. The ledger key `proposal:<id>:post` prevents double posting, and any failure rolls everything back.
- **Reject** needs a note and escalates the case. Authors may reject their own proposal.
- Everything for one case runs under `SELECT ... FOR UPDATE` on the case row.
- Agent proposals are stored with their tokens. Only `creditorName` and `creditorAccount` may carry tokens; `network` must be in `StablecoinNetwork`. A proposal whose tokens no longer resolve is invalidated and the case escalated (`peek` only reports it).
- Identity is the display name, so mock-auth names must be unique.

## Proposal status

What happens to a stored proposal, drawn from `ProposalStatus` (`contract/gateway/proposal.ts`) and its writes in `proposalDecisions.ts` and `proposalRepository.ts`. An `escalate` from the agent is never stored as a proposal: it is audited and escalates the case.

[Open full size ↗](https://edubrovsky86.github.io/payment_ops_agent/proposal-status.html)

```mermaid
stateDiagram-v2
  [*] --> open: submit allowed by policy
  open --> superseded: a newer proposal for the same case (an edit)
  open --> approved: last required approval, fix carried out
  open --> rejected: reviewer rejects, or its tokens no longer resolve
  superseded --> [*]
  approved --> [*]
  rejected --> [*]
```

## Reversals

`ReversalDesk` is the operator flow that reverses a manual (`funding`) posting (docs/domain.md, Reversals); the rules are pure in `reversalPolicy.ts`, the SQL in `ReversalRequestRepository`. Each call is one transaction that locks the original transaction's row first, then the request's: a request (refused and audited when the transaction is not a funding posting, is already reversed, has a request open, or would take a customer account below zero), approvals by two people other than the requester (the second runs the rules again, then posts with `LedgerWriter.reverse` under `reversal:<transaction id>`), or a rejection with a note. A posting of a compliance case would be `compliance` only and a 404 for `ops` (a safeguard: funding has no case). Audit entries go on the posting's case, when it has one, with the transaction as reference.

[Open full size ↗](https://edubrovsky86.github.io/payment_ops_agent/reversal-status.html)

```mermaid
stateDiagram-v2
  [*] --> open: requested, rules allow it
  open --> open: first approval
  open --> posted: second approval, reversal posted
  open --> rejected: an approver or the requester rejects with a note
  open --> rejected: rules no longer allow it on the last approval
  posted --> [*]
  rejected --> [*]
```

## Policy (`policy.ts`, on real values)

- `evaluateProposal` returns `policyAllowed` (`approvalsRequired` 0, 1 or 2, and a reason) or `policyBlocked` (a `BlockCode` and a reason). Checks in order: action allowed for the case (`reviewerActions` adds `escalate` only for the agent; on `compliance` a sanctions match, `isSanctionsHold`, allows only `return_to_sender`, a regulatory case also `request_info`); actor fits the route (rules only on `rules`, the agent only on `agent`, users on any; `escalate` is agent-only; compliance cases only by `compliance` users); a resend carries no amount or currency; sanctions screening of the resend's debtor and resulting beneficiary (`resendCreditor`, the same party `fixPlan` pays), blocked as `sanctions_match` with a reason that names the party, not the list entry; amount limit; approval count (two to release a sanctions match). A `sanctions_match` block on submit or approval moves the case to the compliance route (`heldForSanctions`, `CaseRepository.reroute`), supersedes any open proposal and escalates it.
- `evaluateApproval` checks one approval: not the author, compliance cases by `compliance` only, nothing to approve on an escalation. Names are compared normalized. The caller counts approvals and checks the proposal is still open.
- Limits (`MAX_RETURN_AMOUNT`, `MAX_RESEND_AMOUNT`, `DUAL_APPROVAL_AMOUNT`) are in major units of the payment currency, compared as bigint minor units, and inclusive; each value's reason sits next to it. Two approvals apply to `return_to_sender` and `resend_corrected` at or above the dual amount, and to a resend to a new beneficiary (no settled prior payment from the same debtor account, in the same currency, to the resulting account and network). `request_info` has no amount limit and needs one approval.

Tests: the pure core in `__tests__/`, locking and writing in `tests/integration/gateway`. Depends on: cases, contract, db, errors, ledger, payments, pseudonym, rails, screening.
