# The product

An exceptions desk for a small bank: when a euro or stablecoin payment fails, it figures out why, proposes a fix, gets a human's approval, and posts the fix to the ledger, without ever letting the AI move money on its own.

Working name: Payment Ops Agent

## The problem

Payments fail every day: a wrong account number, a recipient name that doesn't match, a closed account, a sanctions near-match, a stablecoin sent on the wrong blockchain. Every failure leaves money stuck in a holding account, called a suspense account, until someone investigates. At most banks that someone is an operations person reading messages, checking systems and typing notes by hand. It's slow and expensive, and it grows with payment volume.

## Who uses it

- **Operations staff** review the cases and approve or reject proposed fixes.
- **Compliance staff** see every sanctions-related case, because those always go to a human.
- **Engineers** see evals and logs.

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

## The parts

| Part | What it does |
| --- | --- |
| Ledger | Double-entry, append-only, never edited. Debits equal credits, enforced by the database. Holds, suspense account, money stored as integer minor units (EUR cents, USDC to 6 decimals) |
| Payment API | Creates payments. Sending the same request twice moves money once |
| Rail simulator | Pretends to be SEPA and a stablecoin network. Settles or fails payments with real reason codes (AC01, AC04, AM04…) according to scenarios you define |
| Rules engine | Proposes fixes for the easy, known cases with no LLM. A human still approves them |
| Agent | Handles the messy cases with tools such as `compare_names`, `validate_iban`, `check_chain_tx`, `lookup_prior_payments` and `get_payment_events`, then proposes an action and writes its reasoning |
| Policy gateway | The only path to the ledger. Enforces limits, required approvals and allowed actions, and logs every attempt |
| Review UI | A queue of cases: the evidence, the proposed fix, and approve/reject buttons |
| Evals | About 30 realistic cases, scored for rules alone versus rules plus agent, with sanctions cases required to pass every time |

## What makes it credible

- **Money can't be lost:** every action becomes balanced ledger entries, and the database rejects anything unbalanced.
- **The AI can't act alone:** it proposes fixes, the gateway enforces the limits, and a human approves.
- **It's measured:** a public eval score and an honest list of where the agent fails.
- **It's honest about scope:** the rails are simulated, and the README says so.

## Out of scope

Real bank connections, real customer data, card payments, foreign exchange, actual regulatory reporting, rate limiting and real authentication (the login is a mock role picker, and the UI and README say so).

## The demo

A live site and a GitHub repo. Load a batch of failed payments, watch the rules propose fixes for the easy ones and the agent work through the hard ones, approve a fix, and see the ledger entries post and the suspense account return to zero. Then open the eval page to see the score, compared against rules alone.

## Stack

TypeScript, Node, Postgres, the Anthropic SDK (own tool-use loop), an Express server that also serves a small Next.js + React UI, and Docker Compose.
