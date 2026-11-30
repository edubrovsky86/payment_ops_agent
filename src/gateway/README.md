# gateway
The only code that turns a proposal into ledger entries (docs/plan.md, Phase 4). Rules, the agent and reviewers all submit proposals through it; policy decides, humans approve, and only then money moves.

Concepts and entry points:
- `ProposalSubmitter.submit`: the door for rules, the agent and reviewers. `ProposalReviewer`: `approve`, `reject`, `preview`. `GatewayService` implements both, one database transaction per call; `peek` is the read-only dry run for the case detail.
- `policy/`: the pure rule core (see its README).
- `Proposal` and its stored values (source, status, approval decision, confidence). `FixAction` lives in `cases` because the audit log stores it too.
- `fixPosting.ts` (pure) works out the ledger entries of a fix; the dry run and the real posting use the same function, so they are equal.
- Case view reads for the UI (latest proposal with approvals, audit log) live here because they read proposals and approvals.
- `ResendPaymentCreator` is a port: `payments` implements it when the gateway is wired.

Rules enforced:
- Submit: the case is locked, an agent proposal is detokenized (an unknown or misplaced token is blocked), then policy runs. Blocked is audited and a `processing` case is escalated. `escalate` moves the case to `escalated`. Allowed supersedes any open proposal, stores the new one and moves the case to `needs_review`. Rules and the agent need a `processing` case held by `lockedBy` with an unexpired lease; reviewers act on `needs_review` or `escalated`. Anything else is a `ConflictError` and nothing is written.
- Approve: the proposal must be `open` and the case `needs_review`. The author and the wrong role cannot approve (audited, `approvalRefused`). One approval per reviewer. The last required approval carries the fix out in the same transaction: `return_to_sender` posts suspense to the customer, `resend_corrected` creates the new payment through the port and posts suspense to holds, `request_info` moves the case to `awaiting_info`. The ledger key `proposal:<id>:post` guards against double posting. A failure anywhere rolls the whole decision back.
- Reject needs a note and escalates the case. The author may reject their own proposal.
- Everything of one case runs under `SELECT ... FOR UPDATE` on the case row.
- Agent proposals keep tokens in their stored parameters. Only `creditorName` and `creditorAccount` may carry tokens; `network` is checked against the `StablecoinNetwork` allow-list. A stored proposal whose tokens no longer resolve is invalidated and the case escalated (`peek` reports it without changing anything).
- Identity is the display name, so mock-auth names must be unique.

Integration tests: `tests/integration/gateway`. Depends on: auth, cases, db, errors, ledger, money, payments, pseudonym, rails, types.
