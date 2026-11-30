# Work process

How the work in [plan.md](plan.md) gets done: by several agents working in parallel, each on a small piece with its own tests, and a reviewer agent checking everything before it merges. The task list is [tasks.md](tasks.md).

# Roles

| Role | Does | Never does |
|---|---|---|
| **Human** | Sets direction, resolves blockers, approves merges to `main` | |
| **Orchestrator** (main session) | Owns `tasks.md`, starts agents, merges approved branches, keeps `README.md` structure current | Implements feature work while agents are running |
| **Implementer** (one per task) | Builds its task and its tests, inside the paths it owns | Edits files outside its owned paths |
| **Eval agent** | Writes fixtures and graders, runs the eval suite | Writes the code being graded |
| **Reviewer** (separate agent) | Reviews each finished task branch against the rules and invariants | Edits code, merges |

The eval agent and the reviewer must not be the agent that wrote the code under test. An author grading their own work finds fewer problems.

# How a task works

1. **Task definition.** Each task in `tasks.md` names its owner paths, the contracts it builds against, what it depends on, and its done criteria.
2. **Isolated workspace.** One git worktree and one branch per task (`task/<id>-<name>`). Agents never share a working directory.
3. **Build with tests.** The implementer writes unit tests next to the code (`__tests__/`) and integration tests in `tests/integration/` where the project testing guidelines require them. It follows the project coding rules.
4. **Self-check.** `npm run build && npm run type-check && npm run lint (it runs `check:cycles`: no import cycles between modules) && npm run format:check && npm run test:coverage` pass. Integration tests pass if the task has any.
5. **Handoff.** The implementer reports: what was built, what contract it relies on or changed, anything left open. It does not edit `tasks.md`.
6. **Review.** The reviewer reads the diff against the checklist below. Findings go back to the implementer. A task is mergeable when the reviewer has no open findings.
7. **Merge.** The orchestrator merges, marks the task done in `tasks.md`, updates the `README.md` directory table if directories changed, and starts any task that was waiting on this one.

# Splitting work so it parallelizes

- **Contracts first.** Tasks that need the same interface, type or mock wait for a short "contract" task that produces it. Contract tasks are small, run alone, and are marked `[contract]` in `tasks.md`. Typical contents: branded types, constants, interfaces (`LedgerWriter`, `Rail`, `LlmClient`), Zod schemas, and in-memory mocks.
- **One owner per path.** No two running tasks own the same directory or file. If a task needs a change in someone else's path, it asks the orchestrator; it does not make the change.
- **Mocks are checked against the real thing.** Every mock ships with a shared contract test that the real implementation also passes, so unit tests built on a mock stay honest.
- **Shared files have one writer.** `package.json` and the lockfile: the task that needs a dependency adds it, and the orchestrator resolves merge conflicts. Migration numbers are reserved per task in `tasks.md`, so two tasks never create the same number. The task that adds a migration also regenerates `src/db/schema.ts` (`npm run db:types`) in the same branch.
- **Limit concurrency.** Run at most 4 implementers at once. More than that costs more in review and merge conflicts than it saves.
- **Critical path first.** The ledger blocks most things. Start it first and put the contract tasks ahead of it.

# Reviewer agent

The reviewer runs separately from implementers, with its own context, and reviews each task branch as soon as the implementer hands off. It stays running for the whole project, picking up the next finished branch from a queue the orchestrator keeps in `tasks.md`.

It checks:

- **Task scope:** the diff matches the task and touches only the owned paths.
- **Money and ledger:** no JS floats for money, balanced entries, append-only, idempotency keys, atomic transactions.
- **LLM rules:** Zod-validated output, scrubbed input, advisory only, timeouts and fallbacks, prompts and tokens logged.
- **Project coding rules:** injected dependencies, no module-level singletons, no magic strings, explicit return types, custom errors, no `console.log`, parameterized SQL.
- **Tests:** they exist, follow the project testing guidelines, assert on behavior, and cover the failure paths, not only the happy path.
- **Security:** authentication on routes, no secrets in the repo, no sensitive data in logs.

The reviewer writes findings with file and line, ranked by severity. It does not fix them.

# Done criteria for every task

- Quality gates pass (see Self-check).
- Unit tests cover the new code, and coverage stays at or above 80%.
- Integration tests exist where the task touches the ledger, payments or the gateway.
- Reviewer has no open findings.
- Relevant docs (TSDoc, `README.md` directory table) are updated.
- Each `src/` module that is not self-explanatory has a `README.md` saying what is inside, its public entry points, and what it depends on. A task that changes a module keeps that file current.

# When something goes wrong

- **Blocked or contract needs to change:** the implementer stops and tells the orchestrator. The orchestrator updates the contract once, and affected tasks rebase.
- **Failing task after two review rounds:** the orchestrator stops the task and brings it to the human.
- **Conflicting merges:** the later branch rebases onto `main` and re-runs its checks.
