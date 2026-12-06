# gateway

The only code that turns a proposal into ledger entries. Rules, the agent and reviewers submit through it; policy decides, humans approve, then money moves.

Two flows: `proposals/` (submit, approve, reject, and carry out the fix) and `reversals/` (undoing a manual posting: [reversals/README.md](reversals/README.md)). Each flow keeps its own rules: proposal policy, sanctions hold, proposal authors and detokenization live in `proposals/`. `shared/` holds what both flows use: who acts (`policyActor.ts`) and approval counts (`approvalPolicy.ts`). Each flow defines its outcomes next to the code that returns them (`proposals/submission/proposalSubmission.ts`, `proposals/decisions/decisionOutcome.types.ts`, `reversals/reversalOutcome.types.ts`).

- **Pure decisions, thin orchestration.** Policy, approval counts and the fix plan are pure; the orchestration only locks, reads and writes, so a new rule goes into the decisions. The dry run and the posting share the fix plan, so they match.
- **One lock per case.** Every call is one transaction under `SELECT ... FOR UPDATE` on the case row.
- **Tokens only where they belong.** Agent proposals are stored with their tokens, allowed only in `creditorName` and `creditorAccount`. A token that is unknown, misplaced or no longer resolves blocks the proposal and escalates the case.
- **Identity is the display name**, so mock-auth names must be unique.

## Submit and decide

- **Submit:** blocked is audited and escalates the case; allowed supersedes any open proposal and waits for review. Rules and the agent must hold the case's unexpired lease (else `LeaseLostError`); reviewers act on `needs_review` or `escalated` cases, and name the open proposal their edit replaces (`replacesProposalId`, `null` for none): if another is open by now, the edit is refused with 409 `proposal_changed` and nothing is written.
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
  open --> rejected: reviewer rejects, policy blocks it on approval, or its tokens no longer resolve
```

## Fix actions

| Action | Effect | Allowed on |
|---|---|---|
| `return_to_sender` | Money goes back to the customer, and the payment becomes `resolved` | every route (a sanctions match only once cleared, see below) |
| `resend_corrected` | A new payment with corrected beneficiary details (name, IBAN, wallet address or network), same amount and currency | `rules`, `agent` |
| `request_info` | Asks the customer for details. The case waits in `awaiting_info` | every route except a sanctions match (it would tip the customer off) |
| `escalate` | No proposal: a human decides. Only the agent proposes it, and it needs no approval | `agent` |

On the compliance route, policy recomputes what is allowed from the evidence (screening is pure), so nothing extra is stored:

- **Sanctions match** (a party matches, or a resend to a listed party moved the case there; `sanctionsHold` in the evidence): funds held in suspense, the case rests in `escalated`, no `request_info` (tipping off). The one exit is `return_to_sender` for a cleared false positive: two compliance approvals, each with a note. A confirmed match stays held and its suspense never returns to zero in this tool.
- **Regulatory reason** (`RR04`, a flagged stablecoin address) without a sanctions match: `return_to_sender` or `request_info` (documents), by the `compliance` role, usual approval counts.

No resend on either: a compliance case never pays new details.

## Policy

Runs on real values and allows a proposal with 0, 1 or 2 approvals, or blocks it. Checks, in order:

1. **Action allowed for the case** (Fix actions above). `escalate` is agent-only.
2. **Actor fits the route.** Rules only on `rules`, the agent only on `agent`, compliance cases only by `compliance` users.
3. **A resend carries no amount or currency.**
4. **Sanctions screening** of the resend's debtor and resulting beneficiary (corrected fields over the original), at submission and again at approval. A match is blocked (`sanctions_match`) and audited, so neither the agent nor a reviewer's edit can pay a listed name. The case becomes a compliance sanctions hold (open proposal superseded, case escalated) and leaves ops; the reason names the party, not the list entry or score. A stored proposal that fails on approval is invalidated the same way, nothing posted, and the reviewer gets 409 `proposal_changed`.
5. **Amount limits**, then the approval count.

Limits are in major units of the payment currency, compared as `bigint` minor units, inclusive. To change a value, change it here, then in `proposals/policy/` (`checkAmountLimit.ts`, `allow.ts`), whose comments repeat the reason.

| Value | Setting | Why |
|---|---|---|
| `MAX_RETURN_AMOUNT` | 100,000 | Returns go back to the source: low risk. Above it the gateway blocks and the case escalates |
| `MAX_RESEND_AMOUNT` | 25,000 | A resend pays new details, the riskier direction |
| `DUAL_APPROVAL_AMOUNT` | 10,000 | At or above this, a return or resend needs two approvals |
| New beneficiary | always two approvals | A resend to an account or address the customer never paid successfully (no settled prior payment from the same account, currency, beneficiary and network): "your bank details changed" is a classic fraud |
| Releasing a sanctions match | two compliance approvals, each with a note | See Fix actions |
| `request_info` | one approval, no amount limit | Moves no money |
| Proposal author | cannot approve | The author of a `human` proposal (an edit, or a fix for an escalated case) is never its approver |
| Compliance route | only by `compliance` | Freezing and reporting a confirmed hit is out of scope, so money stays held unless compliance clears the match |
