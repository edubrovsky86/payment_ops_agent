---
name: review-invariants
description: Review a diff or branch against this project's money, ledger, LLM, security and design invariants. Use when reviewing a task branch before merge, when the user runs /review-invariants, or after a change to payments, the ledger, the gateway, the agent or the pseudonymizer.
---

# Reviewing against the project invariants

Review the given diff (default: the current branch against `main`, `git diff main...HEAD`). Read what changed and enough of the surrounding code to judge it. Don't edit code. Report findings only.

## Checklist

**Scope**
- The diff matches the task and touches only the paths it owns (orchestrated runs).

**Money and the ledger**
- Amounts are `bigint` minor units paired with a currency; no JS `number` for money, no assumed 2 decimals, no adding across currencies.
- Every ledger transaction is balanced and has at least two entries.
- No `UPDATE` or `DELETE` of ledger rows; corrections are reversing transactions.
- Every money-moving mutation takes an idempotency key, and a replay returns the original result.
- All writes of one operation share one database transaction.
- A check and the write that depends on it are in the same transaction, with `FOR UPDATE` or a conditional `UPDATE`. Look for check-then-write races.
- Balances are derived, never stored. Merged migrations are not edited, and `src/db/schema.ts` matches the migrations.

**The LLM**
- Model output is Zod-validated, never parsed from text.
- No personal data or raw identifiers reach a prompt; values go through the pseudonymizer.
- Model output never writes to the ledger without the gateway and a human approval.
- Every model call has a timeout and a fallback; prompt version, model, latency and tokens are logged.

**Security**
- Every new route requires a reviewer session (`requireReviewer`); a public route is on the list in `src/server/README.md`.
- No secrets in the repo, no secrets or personal data in logs.
- SQL is parameterized.

**Design**
- No interface with a single implementation unless it is an external seam or a mock store for a service with real logic.
- No new file for something that belongs in an existing concept's file; no grab-bag files.
- Time comes from the injected `Clock`; config only from `src/config/env.ts`.
- `app/` imports only `contract/`.
- Errors are domain error classes that keep their `cause`, thrown, not sent.
- No diagram the diff makes wrong is left unchanged: compare the ER diagram (`db/README.md`) with a new migration, a module's state diagram with a changed transition table or status, and the `README.md` overviews with a new process, module or external call.
- Code follows `CODE_STYLE.md` where lint can't check it (file layout, one concept per file, names that say what a file holds).

**Tests**
- New behavior has tests that assert outcomes, including the failure paths. A new unit (even one a refactor created) has its own tests, and a new boundary between parts has a test of what crosses it; only a pure move or rename needs none.
- Pure logic is tested without mocks; repositories have integration tests; in-memory mocks pass the shared contract suite (`vi.fn` stubs need none).
- Tests follow `TESTING.md`.

Lint, type-check and formatting are checked by tools; don't repeat what they report. Run `npm run lint` and `npm run type-check` if you're unsure whether they pass.

## Output

List findings ranked by severity (bug or invariant break first, then design, then nits). Each finding: file and line, what is wrong, and a concrete scenario where it goes wrong. If nothing is wrong, say so and list what you checked.
