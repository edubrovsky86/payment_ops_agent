---
name: prune
description: Whole-repo review for code that is over-engineered, longer than it needs to be, or hand-rolls what the stack or a well-maintained library already does. Gives ranked suggestions to write less without weakening design, safety or the project's invariants, and weighs each new dependency by where it runs (dev, server or browser). Pass a path to limit the scope. Use when the user asks where the code could be smaller, simpler or replaced by a library; not for the current diff (use /simplify) or for whole-system fitness (use architecture-review).
---

# Prune review

Find code the project could delete or replace. Less code to maintain is the goal; fewer lines on their own are not. Never suggest trading readability, a type at a boundary or a safety check for brevity.

Don't edit code. Never call the real model.

The worked example: `scripts/checkModuleCycles.ts` and its test hand-rolled an import-cycle check. dependency-cruiser does it with one config file (`.dependency-cruiser.mjs`, `npm run check:cycles`), as a dev dependency with no runtime cost. That swap (commit 3184e14) is the kind of change to look for.

## 1. Context

- Read `CLAUDE.md`, `docs/coding-style.md` and `docs/decisions.md`, so you know what is deliberate.
- Read `package.json` for what is already installed. A dependency that is already there costs nothing more to use.
- If an argument names a path, review only that path, but still check how the rest of the repo uses what is there.

## 2. What to look for

- **Hand-rolled tools:** scripts, checks and generators that a dev dependency or a lint rule already provides.
- **Re-implemented stack features:** code that does what Node built-ins, Zod (transforms, refinements, `z.infer`), Kysely, Express 5, Next and React 19, Vitest, Tailwind, `clsx` or `tailwind-merge` already do.
- **Ceremony:** interfaces with one implementation that CLAUDE.md wouldn't allow, pass-through layers, wrappers and factories that add nothing, and files a reader wouldn't miss if they were inlined.
- **Repetition:** the same logic in several modules, and near-identical tests, fixtures or mocks.
- **Tests that don't earn their keep:** tests that only exercise the framework, tests that repeat another test, and mocks with their own behavior where a `vi.fn` stub would do.
- **Dead code:** unused exports, files and dependencies. `npx knip` and dependency-cruiser's orphan check can find them; run them read-only.
- **Wasted work:** N+1 queries, repeated computation and needless round trips, when the code shows them.

Measure: count the lines each suggestion would delete and add, tests included.

## 3. What not to touch

- The money, ledger and gateway core: minor units, double-entry checks, append-only rules and their database triggers, idempotency, locking, approvals. This code stays the project's own, even when a library exists.
- Zod parsing at boundaries, pseudonymization, domain error classes, the injected `Clock`.
- Decisions recorded in `CLAUDE.md` or `docs/decisions.md`, such as "no decimal library". Re-open one only if you say why it is now wrong.

## 4. Weigh each library

Every suggestion that adds a dependency states its cost:

- **Where it runs.** The bar rises in this order:
  - dev or build only: no runtime cost;
  - server runtime: install size, startup time, `npm audit` surface and supply-chain risk, which counts for more in a payments app;
  - browser, meaning anything a `'use client'` file imports: it ships to every user. Check its gzipped size and whether it tree-shakes (`npm run build` gives per-route sizes). Prefer the platform or what is already in the bundle.
- **Health:** maintained, widely used, ships its own types, few transitive dependencies, a compatible licence.
- **Net effect:** the code and tests deleted against the config and dependency added. A package that replaces 30 lines but pulls in 40 others is usually a no.

## 5. Report

Write the report to `docs/_prune-review.md`, replacing the previous one. It stays local and is never committed. Read the previous report first and mark each item *new*, *still open* or *done*.

Aim for 800 words or fewer:

1. **Verdict** in one or two lines: how much could go, and where most of it is.
2. **Suggestions**, ranked, under *Do now*, *Do next* and *Consider*. Each item has:
   - a title that names the change ("Replace the cycle script with dependency-cruiser");
   - why, in one sentence;
   - where: file:line;
   - the lines removed and added, approximately;
   - the dependency cost: none, dev, server, or browser with its size;
   - the size of the work.

   Show a short before and after for the top one or two items. List the items from the previous report that are now done in one line.
3. **Not checked**, in one or two lines.
