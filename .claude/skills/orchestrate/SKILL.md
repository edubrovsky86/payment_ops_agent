---
name: orchestrate
description: Run a parallel multi-agent build from docs/tasks.md. Use when starting or continuing an orchestrated build where several implementer agents work in worktrees and a reviewer checks each branch before merge.
---

# Orchestrating a parallel build

Several implementer agents each build one task from [docs/tasks.md](../../../docs/tasks.md) in their own worktree. A separate reviewer checks every branch before it merges. You are the orchestrator.

## Roles

| Role | Does | Never does |
|---|---|---|
| Human | Sets direction, resolves blockers, approves merges to `main` | |
| Orchestrator (you) | Owns `tasks.md`, starts agents, merges approved branches, keeps the `README.md` directory table current | Implements feature work while agents run |
| Implementer (one per task) | Builds its task and its tests inside the paths it owns | Edits files outside its owned paths, edits `tasks.md` |
| Eval agent | Writes fixtures and graders, runs the evals | Writes the code being graded |
| Reviewer (separate agent) | Runs the `review-invariants` skill on each finished branch | Edits code, merges |

The eval agent and the reviewer are never the agent that wrote the code under review.

## A task, step by step

1. **Definition.** Each task in `tasks.md` names its owned paths, what it needs merged first, and its done criteria.
2. **Isolated workspace.** One worktree and branch per task (`task/<id>-<name>`). The implementer runs `npm ci --ignore-scripts` first, or the pre-commit hook fails.
3. **Build with tests**, following `CLAUDE.md` and `TESTING.md`.
4. **Self-check.** `npm run type-check && npm run lint && npm run format:check && npm run test:coverage`, plus the integration tests if the task has any.
5. **Handoff.** The implementer reports what it built, which shared types it relies on or changed, and anything left open.
6. **Review.** Start a reviewer with the `review-invariants` skill on the branch diff. Findings go back to the implementer. A task is mergeable when no finding is open.
7. **Merge.** Merge, mark the task done in `tasks.md`, update the root `README.md` directory table if directories changed, start the tasks that were waiting on this one.

## Splitting work so it parallelizes

- **Shared seams first, and only real seams.** When several tasks need the same interface or type, a short `[contract]` task produces it first and runs alone. A contract task covers external or swappable dependencies (`Rail`, `LlmClient`, `Clock`, the ledger writer and reader), shared domain types and the `contract/` API schemas, with in-memory mocks and a shared contract test for each interface. It does not create an interface for every repository: a store interface appears only when a service with real logic is unit-tested against a mock store.
- **One owner per path.** No two running tasks own the same file or directory. A task that needs a change elsewhere asks you.
- **Shared files have one writer.** The task that needs a dependency adds it to `package.json`; you resolve lockfile conflicts. Migration numbers are reserved per task in `tasks.md`, and the task that adds a migration regenerates `src/db/schema.ts` in the same branch.
- **At most 4 implementers at once.** More costs more in review and merge conflicts than it saves.
- **Critical path first.** The ledger blocks most work; start it early, after its contract task.

## Done criteria for every task

- The self-check gates pass, and coverage stays at or above 80%.
- Integration tests exist where the task touches the ledger, payments or the gateway.
- The reviewer has no open findings.
- TSDoc and the module README are current where the task changed what they describe.

## When something goes wrong

- **Blocked, or a shared type must change:** the implementer stops and tells you. You change it once, and the affected branches rebase.
- **A task fails two review rounds:** stop it and bring it to the human.
- **Conflicting merges:** the later branch rebases onto `main` and reruns its checks.
