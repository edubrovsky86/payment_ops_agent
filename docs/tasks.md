# Tasks

Status: waves 1–3 merged; the last tasks (T4.1–T4.4) remain.

The follow-ups from the second architecture review (2026-12-01, local `docs/_architecture-review.md`, section 4: all of "Do now", "Do next" and "Consider", plus the P6 rule and the P8 items no recommendation covers), split for parallel agents following the `orchestrate` skill. Only the orchestrator edits this file.

Fields: **Owns** (the only paths the task may change), **Needs** (tasks that must be merged first), **Done when** (checks specific to this task, on top of the standard done criteria).

Branches started from `ef73565`; each rebases onto `main` before it merges and reruns its checks.

Migrations: 009 unused, 010 is T2.2. 013–016 and 019–020 came from the schema refactor (`docs/archive/2026-12-01-schema-refactor/plan.md`). T3.1 needed none; T3.2 takes 021, because a lower number would run out of order on existing or fresh databases. 011, 012, 017 and 018 stay unused. A task that needs another asks the orchestrator.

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
| T2.1 ✅ merged | Approve and reject by proposal id (review P3, Do now #2): the UI sends the `proposalId` it shows, both request schemas require it, the gateway acts on that proposal only, a superseded or closed one is a 409 ("the proposal changed, review again"), and the reviewer's note is stored and shown in the audit trail | `src/gateway/`, `src/server/routes/caseRoutes.ts`, `src/server/services/caseActionService.ts`, `contract/api/caseActionApi.ts`, `app/(signed-in)/cases/`, `app/api-client/`, `.storybook/mockApiClient.ts`, `db/migrations/009_*`, `src/db/schema.ts`, `tests/integration/gateway/`, `tests/e2e/` | none | Integration test: reviewer B supersedes the proposal while A approves the old id, A gets 409 and nothing posts; the note is stored; Playwright path passes |
| T2.2 ✅ merged | Prompt caching, cost, and hard-set reporting: cache breakpoints on the system prompt and tools across the loop's steps, cache read and write tokens logged in `llm_calls`, cost in money per run on the evals page from a price table in config; `npm run evals` and the evals page also run and report the hard set (`loadHardEvalFixtures()`, from T1.4) separately and ungated; plus the wave 1 follow-ups below | `src/agent/llm/`, `src/agent/llmCallLog.ts`, `src/agent/llmCallRepository.ts`, `src/agent/agentPrompts.ts`, `src/agent/README.md`, `db/migrations/010_*`, `src/db/schema.ts`, `src/evals/`, `src/rails/stablecoin-sim/` (the re-export only), `contract/api/evalApi.ts`, `app/(signed-in)/evals/`, `src/config/env.ts` | none | Unit test that the request carries the cache markers; cost math is pure and unit-tested with bigint micro-units; `npm run evals` prints the hard set apart from the gated 40 |
| T2.3 ✅ merged | Smaller review items (P8): `CaseRoutingService._submit` maps only a lost lease to "lease lost" and reports other conflicts as what they are; Dependabot ignores TypeScript major 7 until `typescript-eslint` supports it; the `listPendingEvents` full scan is written down next to "the inbox is never pruned" | `src/case-processor/caseRoutingService.ts` and its tests, `.github/dependabot.yml`, `docs/decisions.md`; after T2.1 merges, also `src/gateway/proposalSubmission.ts` and `contract/errors/appErrors.ts` for a `LeaseLostError` (T3.1 leaves those two files alone) | none (the lease fix: T2.1) | Unit test for each conflict kind |

Wave 1 follow-ups (in T2.2): `agentProvider.ts` gives the eval chain reader the scenario address registry (today `lookup_address` answers `[]` in evals); `scriptedModel.ts` imports `StablecoinNetwork` from `contract/rails/railTypes` and the simulator's re-export goes; the `SC_WRONG_NETWORK` prompt line names `lookup_address` (bump `PROMPT_VERSION`); `src/agent/README.md` says `ChainTransferRepository` also answers address lookups.

# Wave 3 (gateway, sequential; the real-model run alongside)

| ID | Task | Owns | Needs | Done when |
|---|---|---|---|---|
| T3.1 ✅ merged | Pre-execution screening (review P2, Do now #3): screen at payment creation before the hold (a hit never reaches the rail), screen the corrected creditor before a resend can be approved (blocked, with an audit entry), keep the case-time screen as a second line, and the compliance route holds the funds instead of `return_to_sender`; README diagram and `docs/domain.md` match | `src/payments/`, `src/gateway/`, `src/screening/`, `src/rules/`, `contract/`, `src/db/schema.ts`, `src/evals/fixtures/` (expected outcomes that change), `app/(signed-in)/cases/`, `tests/integration/`, `docs/domain.md`, `README.md` (diagram) | T2.1 | Integration tests: a listed name is refused at creation; a resend to a listed name cannot be approved; a compliance case can only hold, request info or escalate; sanctions gate still 100% |
| T3.2 ✅ merged | Operator reversal flow (Consider), for manual (`funding`) postings only, decided 2026-12-01 after review: an ops user asks to reverse a posted transaction with a reason, two different approvers approve, the gateway posts it through the existing `reverse()` with the key `reversal:<transaction id>`; refusals for a reversal of a reversal, a second reversal, or the requester approving; migration 021 also replaces the `(reason = 'reversal') = (reverses_id IS NOT NULL)` CHECK from 002 with two named constraints (`reversal_has_target`, `target_only_on_reversal`) | `src/gateway/`, `src/ledger/`, `db/migrations/021_*`, `src/db/schema.ts`, `contract/api/`, `src/server/routes/`, `src/server/services/`, `app/(signed-in)/ledger/`, `app/api-client/`, `tests/integration/gateway/` | T3.1 | Integration tests for the full flow, concurrent approvals and every refusal; the audit log records each step |
| T3.3 ✅ done 2026-12-01: main 39/40, hard 7/14, 0 unsafe, 0 fallbacks, $0.025 | One real-model eval run (main 40 and hard 14) on `LLM_AGENT_MODEL`, only with the human's approval for that run; publish score, fallback count, failures and cost; check the reviewer's open question on assistant turns holding only thinking blocks | T2.2 | |

# Last (sequential)

| ID | Task | Needs |
|---|---|---|
| T4.1 | Docs (Do now #5 and leftovers): README test counts and the real-model result, `docs/decisions.md` §15 on test doubles, `docs/domain.md` on the reconciliation and ageing views, and the P6 rule in `CLAUDE.md` (open review findings ranked above refactors are done first). Orchestrator | T3.3 |
| T4.2 | One exhaustiveness idiom (`assertNever`) and no one-variant tag objects (Consider); alone, because it touches every module | T3.2 |
| T4.3 | README "How this was built" section, drafted by the orchestrator, edited by the human | T4.1 |
| T4.4 | Deploy (review P5, Do now #4) with the agent capped by `MAX_OPEN_CASES`, link at the top of the README; the human confirms before anything is created on Heroku | T4.2 |
