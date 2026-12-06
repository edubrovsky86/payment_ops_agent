---
name: code-analysis
description: Concise code-level review of practices and patterns across the repo (architecture and design principles, TypeScript, React, use of the stack, fit to product goals), with ranked problems and fixes. Pass a path to limit scope. Not for whole-system fitness (architecture-review), front-end depth (frontend-review), code to delete (prune) or a diff (review-invariants).
---

# Code analysis: practices and patterns

Review the code as a senior TypeScript engineer would. Judge the code, not the docs. The project's rules (`AGENTS.md`, `CODE_STYLE.md`, `TESTING.md`) are part of what you review; if one makes the code worse, say so.

Don't edit code. Never call the real model.

## 1. Context

- Read `docs/product.md` and `AGENTS.md`; skim `docs/decisions.md` so deliberate choices aren't reported as defects.
- If an argument names a path, review only that, but check how the rest of the repo uses it.

## 2. Read the code

Sample real code across `src/` (payments, ledger, gateway, agent, cases, server) and `app/`, the largest files first (`wc -l`). Run read-only measures where they help: `npm run lint`, `npx knip`, test counts and coverage. Back every claim with file:line.

## 3. Assess

- **Architecture principles:** boundaries, dependency direction, cohesion and coupling, single source of truth, pure core vs I/O.
- **Design:** readable, modular, reusable without premature abstraction, testable and tested (would the tests catch real bugs?), resilient to errors (failure paths, retries, timeouts, partial writes), performant and efficient (queries, N+1, round trips, re-renders), how it scales.
- **Patterns:** used where they pay, missing where they would, or ceremony.
- **TypeScript:** types at boundaries, unions over flags, no `as` or `any` leaks, async and error handling.
- **React:** server vs client components, state and data flow, effects, component size, accessibility.
- **Stack and libraries:** right choice, used idiomatically, hand-rolled where a library fits, or a library where code would do.
- **Product goals:** does the code deliver what `docs/product.md` promises? Gaps, and code that serves no goal.

Separate defects from debt and from taste. Don't pad.

## 4. Report

Reply in chat, at most ~400 words. No analysis section.

1. **Verdict:** two lines, with one grade per area above (strong / good / mixed / weak).
2. **Problems and fixes:** at most 8, ranked. Each is one line: the fix as the title, why, file:line, size (hours or days).
3. **Keep:** one line on what is done well and should not change.
4. **Not checked:** one line.
