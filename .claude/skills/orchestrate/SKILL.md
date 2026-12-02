---
name: orchestrate
description: Run a parallel multi-agent build from a docs/work/<name>/tasks.md. Use when starting or continuing an orchestrated build where several implementer agents work in worktrees and a reviewer checks each branch before merge.
---

# Orchestrating a parallel build

Several implementer agents each build one task from the build's `docs/work/<name>/tasks.md` in their own worktree. A separate reviewer checks every branch before it merges. You are the orchestrator.

Every piece of work, orchestrated or not, lives in its own folder while it is active: `docs/work/<name>/plan.md` (what and why) and, for an orchestrated build, `docs/work/<name>/tasks.md` (the board you keep). You create `tasks.md` when the build starts ([docs/archive/2026-11-30-initial-build/tasks.md](../../../docs/archive/2026-11-30-initial-build/tasks.md) shows the format). When every task has merged, move the folder to `docs/archive/<start date>-<name>/` and fix the links that pointed into it. An archive folder holds Markdown only: `plan.md`, `tasks.md` for an orchestrated build, and at most one other note (such as an issue list). Delete screenshots, mockups and other files when archiving; git history keeps them, so say in `plan.md` which commit has them.

## When to use this

Only when the decision rule in `AGENTS.md` (How work is run) says the work is parallel and the human agreed. Typical fits: a feature build whose modules are independent once their shared types exist, or consolidating modules that don't depend on each other. Poor fits: cross-module renames, interface removals, codemods and changes to the ledger or the gateway; run those sequentially, still with an independent reviewer.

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
2. **Isolated workspace.** One worktree and branch per task (`task/<id>-<name>`). A worktree has only tracked files, so before starting an implementer, copy the gitignored env files into it (`cp .env .env.local <worktree>/`, whichever exist) and run `npm ci --ignore-scripts` there, then `npm run prepare` to install the git hooks (skipping scripts skips that too), or the pre-commit hook doesn't run and the integration tests fail. Integration tests create their own throwaway databases on the server `DATABASE_URL` points to, so their data never collides, but two suites running at once exhaust the server's connection limit ("too many clients"). Run integration tests one at a time: implementers skip `npm run test:integ` while another task may be running it, and you run it for each branch before merging.
3. **Build with tests**, following `AGENTS.md` and `TESTING.md`.
4. **Self-check.** `npm run type-check && npm run lint && npm run format:check && npm run test:coverage && npm run test:stories`, plus the integration tests if the task has any.
5. **Handoff.** The implementer reports what it built, which shared types it relies on or changed, and anything left open.
6. **Review.** Start a reviewer with the `review-invariants` skill on the branch diff. Findings go back to the implementer. A task is mergeable when no finding is open.
7. **Merge.** Merge, mark the task done in `tasks.md`, update the root `README.md` directory table if directories changed, start the tasks that were waiting on this one.

## Splitting work so it parallelizes

- **Shared seams first, and only real seams.** When several tasks need the same interface or type, a short `[contract]` task produces it first and runs alone. A contract task covers external or swappable dependencies (`Rail`, `LlmClient`, `Clock`, the ledger writer and reader), shared domain types and the `contract/` API schemas, with in-memory mocks and a shared contract test for each interface. It does not create an interface for every repository: a store interface appears only when a service with real logic is unit-tested against a mock store.
- **Build seams are temporary.** An interface added only so tasks can build in parallel (a task builds against a mock of something another task hasn't finished) is a build seam, not a design decision. The contract task marks each interface it creates as a *permanent seam* (external system or swappable implementation: `Rail`, `LlmClient`, `Clock`, the ledger) or a *build seam*, and lists the build seams in `tasks.md` with the task that implements them. A build seam gets `/** Build seam: remove after <task id> merges. */` on its declaration so a reader knows it is scaffolding.
- **One owner per path.** No two running tasks own the same file or directory. A task that needs a change elsewhere asks you.
- **Shared files have one writer.** The task that needs a dependency adds it to `package.json`; you resolve lockfile conflicts. Migration numbers are reserved per task in `tasks.md`, and the task that adds a migration regenerates `src/db/schema.ts` in the same branch.
- **At most 4 implementers at once.** More costs more in review and merge conflicts than it saves.
- **Critical path first.** The ledger blocks most work; start it early, after its contract task.

## Closing the build: remove the build seams

The last wave of every orchestrated build is a **seam removal task**, and the build is not done until it merges:

1. List the remaining build seams: `grep -rn "Build seam:" src contract app`, plus every interface that now has one real implementation (count `implements` and factory functions per interface).
2. For each one, keep it only if it now meets the rule in `AGENTS.md` (two real implementations, an external system, or a mock store for a service with real branching, with a shared contract suite). Write the reason in the task report.
3. Otherwise make the consumers depend on the implementation directly, delete the interface and its mock, and rewrite the affected unit tests as pure-logic tests or integration tests (the testing layers in `AGENTS.md`).
4. Run the full gates, including the integration tests.

The reviewer checks this task like any other, and the done criteria below require it.

## Done criteria for every task

- The self-check gates pass, and coverage stays at or above 80%.
- Integration tests exist where the task touches the ledger, payments or the gateway.
- The reviewer has no open findings.
- TSDoc and the module README are current where the task changed what they describe.
- For the build as a whole: the seam removal task has merged, and no `Build seam:` comment is left.

## When something goes wrong

- **Blocked, or a shared type must change:** the implementer stops and tells you. You change it once, and the affected branches rebase.
- **A task fails two review rounds:** stop it and bring it to the human.
- **Conflicting merges:** the later branch rebases onto `main` and reruns its checks.
