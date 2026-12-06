---
name: architecture-review
description: Independent review of the whole system against what the product is meant to achieve, drawing on software architecture, TypeScript and Node practice, and payments-domain knowledge. Gives a short verdict, then ranked recommended changes covering stack, architecture, implementation, logic and process; pass `verbose` for the full analysis as well. Use when the user asks whether the project is good overall, what to change, or for a design or architecture review; not for reviewing a single diff (use review-invariants for that).
---

# Architecture and product review

Judge the project as a senior engineer and payments practitioner would. Ask whether it is the right thing, built the right way, for what it is meant to achieve. The project's own rules (`AGENTS.md`) are part of what you review, not the standard you review against. If a rule produces worse software, say so.

Don't edit code. Never call the real model: no `npm run evals -- --real`, and no case processor with an API key.

## 1. Understand the intent

Read these first:
- `docs/product.md`: what it does and for whom.
- `docs/_role.md`, if present: the role this demo targets, so you know what an evaluator will look for. It is private, so don't quote it at length.
- `README.md`, `docs/domain.md` and the module READMEs it lists, `docs/decisions.md`.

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

Write the report to `docs/_architecture-review.md`, replacing the previous one (it is local only and never committed). Read the previous report first, if there is one, so you can mark which items are new.

The report leads with what to change. Analysis supports the recommendations; it is not the product. Say each thing once, lead with the point, and use plain words a non-specialist can follow.

**Default** (no argument). About one screen of summary, then the recommendations. Aim for 600–900 words in total.

1. **Summary**, at most five lines:
   - the verdict in one sentence;
   - the grades on one line, strong / good / mixed / weak, for fitness for purpose, architecture, domain correctness, code quality and LLM design;
   - how an evaluator for the target role would see it, in one sentence;
   - the one change that matters most, and why.
2. **Recommended changes.** This is the main section and takes most of the report. One numbered list in priority order, under the headings *Do now*, *Do next* and *Consider*. Each item has:
   - a title that says the change ("Approve by `proposalId`"), not the problem area;
   - why, in one sentence: what goes wrong, or what is lost, if it is left;
   - where: file:line, or the measurement that shows it;
   - the size (hours or days), and *new* or *still open* if a previous report exists.

   Give a short before-and-after for the top one or two items. Put the items the previous report recommended that are now done in one line at the end of the section.
3. **Not checked**, in one or two lines, so nobody over-trusts the review.

**Verbose** (invoked with `verbose`). Summary and recommended changes as above, unchanged, then the analysis, then *Not checked* last:

- **Analysis:** for each area in step 3, what is good and what is wrong and why it matters for this product; the decisions worth keeping; how a hiring reviewer for the target role would see the project. Back each claim with file:line or a measurement. Separate defects from design debt and from taste.
