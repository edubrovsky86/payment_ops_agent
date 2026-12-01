# Tasks

Status: wave 1 merged; wave 2 not started.

The follow-ups from the second architecture review (2026-12-01, local `docs/_architecture-review.md`, section 4 "Do now" #1, "Do next" and "Consider"), split for parallel agents following the `orchestrate` skill. Only the orchestrator edits this file.

Fields: **Owns** (the only paths the task may change), **Needs** (tasks that must be merged first), **Done when** (checks specific to this task, on top of the standard done criteria).

Branches started from `ef73565`; each rebases onto `main` before it merges and reruns its checks.

Migrations reserved: 009 for T2.1, 010 for T2.2. A task that needs another asks the orchestrator.

Dropped (the review's section 7, agreed 2026-12-01): merging integration coverage into the unit report, and simplifying the `CLAUDE.md` rules as a separate task.

# Wave 1 (parallel)

| ID | Task | Owns | Needs | Done when |
|---|---|---|---|---|
| T1.1 ✅ merged | Agent API fix (review P1): the final proposal comes back through a strict `submit_proposal` tool (`tool_choice` auto) or `output_config.format`, validated by the existing Zod schema; explicit `output_config.effort` (`medium`); `max_tokens` about 16,000; thinking blocks kept in `LlmContentBlock` and passed back unchanged on the next step; the scripted eval model speaks the new protocol | `src/agent/` except `src/agent/tools/caseTools.ts`, `chainReader.ts`, `chainTransferRepository.ts`; `src/evals/runner/scriptedModel.ts`, `src/evals/runner/agentProvider.ts` | none | Unit tests cover a thinking block round-tripped across a tool step, a `max_tokens` stop, preamble text before the tool call, and an invalid `submit_proposal` input (escalates); scripted evals still score 40/40 |
| T1.2 ✅ merged | Wrong-network evidence (review P4, #7): per-network address registry in the stablecoin simulator and a read-only `lookup_address` tool; chain constants and `StablecoinNetwork` move out of the simulator into `contract/rails/` so no production file imports `src/rails/stablecoin-sim/`; `docs/domain.md` wrong-network text matches | `src/rails/stablecoin-sim/`, `scenarios/stablecoin/`, `src/agent/tools/caseTools.ts`, `src/agent/tools/chainReader.ts`, `src/agent/tools/chainTransferRepository.ts`, `contract/rails/`, import lines in `src/agent/proposalTokenCheck.ts` and `src/gateway/proposalDetokenization.ts`, `docs/domain.md` | none | `grep -rn "stablecoin-sim" src --include=*.ts` finds only the simulator, its wiring and tests; the tool takes a token and resolves it server-side; the no-write-tool test still passes |
| T1.3 ✅ merged | Suspense ageing and reconciliation (#9): a read view of open suspense amounts by age bucket per rail, and a settlement reconciliation check (rail settlement balance against settled payments, holds against in-flight payments) shown with any difference | `src/ledger/` (read queries only), `src/server/routes/ledgerRoutes.ts`, `src/server/services/` (new ledger read service), `contract/api/ledgerApi.ts`, `app/(signed-in)/ledger/`, `tests/integration/ledger/` | none | Integration tests for both queries; ageing uses the injected `Clock`; pure bucketing and comparison unit-tested; stories for each new component state |
| T1.4 (eval agent) ✅ merged | 10 to 15 harder fixtures written without reading `scriptedModel.ts` or the rules: ambiguous replies, two plausible corrections, non-Latin names, `NARR` text, an injection attempt | `src/evals/fixtures/`, `src/evals/graders/` | none | Every fixture validates; the scripted score on the new set is reported separately from the original 40 |

# Wave 2 (parallel)

| ID | Task | Owns | Needs | Done when |
|---|---|---|---|---|
| T2.1 | Operator reversal flow: an ops user asks to reverse a posted transaction with a reason, two different approvers approve, the gateway posts it through the existing `reverse()` with the idempotency key `reversal:<transaction id>`; refusals for a reversal of a reversal, a second reversal, or a requester approving | `src/gateway/`, `src/ledger/`, `db/migrations/009_*`, `src/db/schema.ts`, `contract/api/`, `src/server/routes/`, `src/server/services/`, `app/(signed-in)/ledger/`, `tests/integration/gateway/` | T1.3 | Integration tests for the full flow, concurrent approvals and every refusal; the audit log records each step |
| T2.2 | Prompt caching, cost, and hard-set reporting: cache breakpoints on the system prompt and tools across the loop's steps, cache read and write tokens logged in `llm_calls`, cost in money per run on the evals page from a price table in config; `npm run evals` and the evals page also run and report the hard set (`loadHardEvalFixtures()`, from T1.4) separately and ungated | `src/agent/llm/`, `src/agent/llmCallLog.ts`, `src/agent/llmCallRepository.ts`, `db/migrations/010_*`, `src/db/schema.ts`, `src/evals/runner/`, `src/evals/README.md`, `src/agent/agentPrompts.ts`, `src/agent/README.md`, `contract/api/evalApi.ts`, `app/(signed-in)/evals/`, `src/config/env.ts` | T1.1, T1.4 | Unit test that the request carries the cache markers; cost math is pure and unit-tested with bigint micro-units |

Post-merge follow-ups from wave 1 (T2.2, which owns `src/evals/runner/`, takes them, plus `src/agent/agentPrompts.ts` and `src/agent/README.md`): `agentProvider.ts` gives the eval chain reader the scenario address registry (today `lookup_address` answers `[]` in evals); `scriptedModel.ts` imports `StablecoinNetwork` from `contract/rails/railTypes` and the simulator's re-export goes; the `SC_WRONG_NETWORK` prompt line names `lookup_address` (bump `PROMPT_VERSION`); `src/agent/README.md` says `ChainTransferRepository` also answers address lookups.

# After wave 2

| ID | Task | Needs |
|---|---|---|
| T3.1 | One real-model eval run, only with the human's approval for that run; publish score, fallback count, failures and cost | T1.1, T1.4, T2.2 |
| T3.2 | README "How this was built" section, drafted by the orchestrator, edited by the human | T3.1 |
| T3.3 | One exhaustiveness idiom (`assertNever`) and no one-variant tag objects (review C3); runs last and alone because it touches every module | everything above |
