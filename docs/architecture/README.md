# Architecture

Diagrams of the whole system. Diagrams of one module are in that module's README; the database is in [db/README.md](../../db/README.md).

## System overview

The two processes, what runs in each, and what they talk to. Drawn from `src/server/README.md` and `src/case-processor/README.md`.

[Open full size ↗](https://edubrovsky86.github.io/payment_ops_agent/system-overview.html)

```mermaid
flowchart LR
  reviewer([Reviewer in a browser])

  subgraph web["Web process: src/server"]
    api["Express /api"]
    next["Next.js UI (app/)"]
    payments["payments: create (screened), rail events, recovery"]
    sims["Rail simulators (src/rails)"]
    gwWeb["gateway: approve, reject"]
  end

  subgraph worker["Case processor: src/case-processor"]
    claim["claim a case (lease)"]
    rules["screening + rules"]
    agent["agent (tool-use loop)"]
    gwSubmit["gateway: submit"]
  end

  db[(Postgres)]
  llm[[Anthropic API]]

  reviewer -->|HTTP| api
  api -->|every non-/api request| next
  next -->|reads and writes| api
  api --> payments
  api --> gwWeb
  payments -->|submit| sims
  sims -->|rail events| payments
  payments --> db
  gwWeb -->|resend_corrected: new payment| payments
  gwWeb --> db
  claim --> db
  claim --> rules
  rules -->|known case: rule proposal| gwSubmit
  rules -->|messy case| agent
  agent -->|tokens only| llm
  agent -->|read-only tools| db
  agent -->|proposal| gwSubmit
  gwSubmit --> db
```

- The processes share nothing but Postgres. Several case processors can run at once (see `src/case-processor/README.md`).
- Only the gateway writes fixes to the ledger, and only after a human approval.
- The web process never calls the model.

## Payment exception flow

What happens from a failed payment to a posted fix, on the main path: a rail rejection, then one approval. Drawn from `docs/domain.md` (Postings, Fix actions) and the gateway and cases READMEs.

[Open full size ↗](https://edubrovsky86.github.io/payment_ops_agent/exception-flow.html)

```mermaid
sequenceDiagram
  participant Rail as Rail simulator
  participant Pay as payments
  participant Ledger as ledger
  participant Cases as cases
  participant CP as case-processor
  participant GW as gateway
  actor Reviewer

  Note over Pay: at creation both parties were screened: a listed party is rejected before the hold and never reaches the rail
  Rail->>Pay: railRejected (reason code)
  Pay->>Ledger: post holds → suspense (payment:ID:fail)
  Note over Pay: payment submitted → failed
  Pay->>Cases: openCase, route decided by screening and rules
  Note over Cases: case new (a compliance case starts escalated)

  CP->>Cases: claimNext: case new → processing, with a lease
  alt reason code has a rule
    CP->>CP: evaluateRules gives a rule proposal
  else messy case
    CP->>CP: agent investigates (tokens only) and proposes
  end
  CP->>GW: submit(proposal, lockedBy)
  GW->>GW: detokenize, evaluateProposal (policy)
  GW->>Cases: proposal open, case → needs_review

  Reviewer->>GW: approve (two approvals at or above the dual amount or for a new beneficiary)
  GW->>Ledger: post suspense → customer or holds (proposal:ID:post)
  GW->>Cases: proposal approved, case → closed
  GW->>Pay: payment failed → resolved
  Note over GW,Ledger: one database transaction, written to audit_log
```

Branches left out of the picture:
- Policy blocks the proposal, the agent proposes `escalate`, or it fails or times out: the case goes to `escalated`, and a reviewer creates a `human` proposal.
- A reviewer rejects the proposal (with a note): the case goes to `escalated`.
- `request_info` posts nothing: the case waits in `awaiting_info` until the customer replies, then starts again at `new`.
- `resend_corrected` creates a new payment, posts suspense → holds for it, and the new payment follows the normal lifecycle.
