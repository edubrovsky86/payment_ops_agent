---
name: architecture-review
description: Independent review of the whole system against what the product is meant to achieve, drawing on software architecture, TypeScript and Node practice, and payments-domain knowledge. Gives a verdict and ranked recommendations covering stack, architecture, implementation, logic and process. Use when the user asks whether the project is good overall, what to change, or for a design or architecture review; not for reviewing a single diff (use review-invariants for that).
---

# Architecture and product review

Judge the project as a senior engineer and payments practitioner would. Ask whether it is the right thing, built the right way, for what it is meant to achieve. The project's own rules (`CLAUDE.md`, `docs/coding-style.md`) are part of what you review, not the standard you review against. If a rule produces worse software, say so.

Don't edit code. Never call the real model: no `npm run evals -- --real`, and no case processor with an API key.

## 1. Understand the intent

Read these first:
- `docs/product.md`: what it does and for whom.
- `docs/_role.md`, if present: the role this demo targets, so you know what an evaluator will look for. It is private, so don't quote it at length.
- `README.md`, `docs/domain.md`, `docs/decisions.md`.

Write down in a few lines what success means for this project: for its users and for whoever evaluates it. Judge everything against that.

## 2. Look at the system

Read enough real code to back every claim with a file and line. Don't judge from docs alone. Cover at least:
- **The money path:** ledger posting, balances, idempotency, reversals, the database constraints and triggers.
- **The payment and case lifecycles:** state machines, the failure handler, the case queue and leases, recovery.
- **The fix path:** rules, the agent loop and its tools, pseudonymization, the gateway policy and approvals, the audit log.
- **The edges:** the web layer (Express and Next), auth, the UI data flow, configuration, logging, deployment, CI, evals and tests.

Measure where it helps: file and module counts, test counts and coverage, the dependency graph, the size of the largest functions.

## 3. Assess

For each area, say what is good and what is wrong, and why it matters for this product.

- **Fitness for purpose:** does it solve the stated problem? Is anything important missing, or built but not needed? Is the scope right for a demo, neither a toy nor over-built?
- **Architecture:** process model, boundaries and data flow, coupling, the source of truth, failure modes, operability, and how it would scale or evolve. Compare it with the obvious simpler alternative.
- **Stack:** is each technology the right choice here? Name the realistic alternative and the trade-off. Don't propose a change for fashion.
- **Domain correctness:**
  - Double-entry and append-only ledger design.
  - Idempotency and exactly-once effects.
  - Concurrency: isolation levels, locks, check-then-write.
  - Money representation, rail semantics (SEPA reason codes, returns, stablecoin finality), suspense and reconciliation.
  - Sanctions screening, maker-checker approvals, audit, and the regulatory expectations a payments company would have.
- **LLM design:** where the model adds value and where it shouldn't be used. Safety (prompt injection, personal data), determinism, evals that mean something, cost control, fallbacks.
- **Code quality:**
  - **TypeScript and Node practice:** types at boundaries, errors, async and resources.
  - **Design:** patterns used well, or overused and adding ceremony; readability for a newcomer; test strategy and whether the tests would catch real bugs.
- **Security and privacy:** authentication and authorization, secrets, injection, data exposure, the dependency surface.
- **Process:** do the repo's rules, docs and tooling help or hinder? What would a new engineer struggle with?

Separate real defects (wrong behavior, risk) from design debt and from taste. Don't pad the list.

## 4. Report

1. **Verdict:** one paragraph, then a grade from strong / good / mixed / weak, for each of fitness for purpose, architecture, domain correctness, code quality and LLM design.
2. **What is good:** the decisions worth keeping, briefly.
3. **Problems, ranked by impact:** each with evidence (file:line or measurement), why it matters for this product, and the fix.
4. **Recommendations:** what to do differently, grouped as *do now*, *do next* and *consider*. Give each a rough size (hours, days) and say what it costs if left undone.
5. **How an evaluator would see it:** the impression a hiring reviewer for the target role would form, and the two or three changes that would most improve it.
6. **What you didn't check**, so nobody over-trusts the review.
