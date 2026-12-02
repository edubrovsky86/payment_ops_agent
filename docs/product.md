# The product

Payment Ops Agent is an exceptions desk for a small bank. When a euro or stablecoin payment fails, it finds out why, proposes a fix, gets a human's approval and posts the fix to the ledger. The AI never moves money on its own.

## The problem

Payments fail every day: a wrong account number, a name mismatch, a closed account, a sanctions near-match, a stablecoin on the wrong chain. Each failure leaves money in a suspense account until someone investigates, usually by hand. That is slow, costly and grows with volume.

## Who uses it

**Operations staff** review cases and approve or reject fixes. **Compliance staff** see every sanctions case, which always goes to a human. **Engineers** see evals and logs.

## How it works

```text
Payment fails on the rail (simulated SEPA or stablecoin)
  → money moves to the suspense account in the ledger
  → 1. Screening: sanctions near-match? → compliance staff only, no rules or agent
  → 2. Rules engine: simple, known case? → propose the fix without an LLM (e.g. closed account → return)
  → 3. Agent: messy case → investigate with tools, propose a fix, write a case note
  → 4. Policy gateway: is this fix allowed? (limits, approvals needed, allowed actions only)
  → 5. Human review: every fix, rule fixes included → approve / reject / edit in the UI
  → 6. Ledger: post balanced entries (return or resend); suspense goes back to zero
```

**The ledger** is double-entry and append-only, with balance enforced by the database and money in integer minor units (EUR cents, USDC to 6 decimals). **The payment API** is idempotent: a repeated request moves money once. **The rail simulator** settles or fails payments with real reason codes (AC01, AC04, AM04…) per scenario. **The policy gateway** is the only path to the ledger and logs every attempt. **The evals** score rules alone against rules plus agent, and sanctions cases must pass every time.

## What makes it credible

- **Money can't be lost:** every action is balanced ledger entries, and the database rejects anything unbalanced.
- **The AI can't act alone:** it proposes, the gateway enforces limits, a human approves.
- **It's measured:** a public eval score and an honest list of where the agent fails.
- **It's honest about scope:** the rails are simulated, and the README says so.

## Out of scope

Real bank connections, real customer data, card payments, foreign exchange, regulatory reporting, rate limiting and real authentication (the login is a mock role picker, and the UI and README say so).

## The demo

Load a batch of failed payments, watch rules fix the easy ones and the agent work the hard ones, approve a fix, and see the entries post and suspense return to zero. The eval page shows the score against rules alone.

## Stack

TypeScript, Node, Postgres, the Anthropic SDK (own tool-use loop), Express serving a Next.js and React UI, and Docker Compose.
