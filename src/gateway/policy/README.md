# gateway/policy
Pure gateway policy core, no I/O. The caller passes a proposal with real values (the gateway detokenizes first).

- `evaluateProposal` returns `policyAllowed` (with `approvalsRequired` 0, 1 or 2 and a reason) or `policyBlocked` (with a `BlockCode` and a reason). Checks run in order: action allowed for the route, actor (a proposer must fit the route: rules only on `rules`, the agent only on `agent`, users on any; `escalate` is agent-only; compliance-route cases only by a `compliance` user), a resend cannot carry an amount or currency, amount limit, approval count.
- `evaluateApproval` checks one approval: the author of a proposal cannot approve it, compliance-route cases are approved by `compliance` only, an escalation has nothing to approve. Author and approver are matched by normalized display name. The caller counts approvals and checks the proposal is still open.

Limits (`MAX_RETURN_AMOUNT`, `MAX_RESEND_AMOUNT`, `DUAL_APPROVAL_AMOUNT`) are in major units of the payment currency with their reasons next to the values, compared as bigint minor units; a limit is inclusive. Two approvals apply to `return_to_sender` and `resend_corrected` at or above the dual amount, and to a resend to a new beneficiary (no settled prior payment from the same debtor account, in the same currency, to the resulting account and network). `request_info` has no amount limit and needs one approval.

Depends on: auth (`Role`), cases, money, payments, errors.
