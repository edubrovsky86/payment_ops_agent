# Refactor plan

Bring the code in line with the current rules in `CLAUDE.md`: fewer, larger files grouped by concept; interfaces only at real seams; pure logic unit-tested; tags from one object per concept. No behavior changes and no new features. When this is done, move this file to `docs/archive/`.

## Why

The code was built under earlier rules ("one function per file", "depend on small interfaces", "move it to its own file"). They produced:

| Measure (non-test source, `src/` + `contract/` + `app/`) | Now |
|---|---|
| Source files | 404 |
| Files with 15 or fewer non-blank lines (`src/` + `contract/`) | 87 |
| Interfaces with methods / with at most one real implementation | 49 / 43 |
| Per-variant union tag constants (`export const ApprovalRecorded = 'approvalRecorded'`) | 51 |
| `index.ts` barrels | 17 |
| Unit coverage of `src/gateway` (the module that writes fixes) | 29% |

Reading a feature means opening many tiny files and stepping through interfaces that have one implementation. The gateway's decision logic, the most important code, is covered only by integration tests.

## Rules for every task

- **Behavior-preserving.** Stored values, API responses, ledger postings and log fields don't change. If a task finds a real bug, it stops and reports it rather than fixing it inside a refactor.
- **One module per task**, all phases below applied to it together, so tasks own disjoint paths and can run in parallel (see Order).
- **Same gates as any task**, plus the integration tests for modules that touch Postgres and the Playwright path for `app/` changes.
- **Tests move with the code.** When files merge, their tests merge into one file per behavior area.
- **No new rules mid-refactor.** If a rule in `CLAUDE.md` turns out to be wrong, report it; the rule changes first, then the code.

## The changes

### 1. Interfaces only at real seams

Keep an interface when one of these holds; otherwise the consumer depends on the class directly and tests use the class with mocked collaborators or an integration test.

| Keep: reason | Interfaces |
|---|---|
| External system or swappable implementation | `Rail`, `LlmClient`, `Clock`, `AgentTool`, `ApiClient`, `AgentProvider` |
| Mock passes a shared contract suite with the real one | `LedgerWriter`, `LedgerReader`, `PaymentStore`, `CaseOpener` (also the port that keeps `payments` from importing `cases`) |
| Store mock for a service with real branching | `CaseStore`, `CaseViewReader`, `EvalRunStore`, only where the services that use them keep unit tests of real logic after phase 3. Their `vi.fn` mocks need no contract suite (only in-memory mocks do) |

Remove (default verdict; a task may keep one with a written reason):

- **Ports with no mock and one implementation:** `ChainTransferReader`, `CustomerReplyRecorder`, `InFlightPayments`, `PaymentRecoverer`, `CreatedPaymentSubmitter`, `CreatedPaymentSender`, `RailEventReplayer`, `ResendPaymentCreator`, `TransferSource`, `PaymentTransaction`, `CaseBudget`.
- **Case-processor role slices:** `CaseEscalation`, `CaseEscalator`, `CaseLookup`, `CaseProposer`, `CaseWork`. Depend on `CaseStore` and the gateway class.
- **Gateway split into reviewer and submitter:** `ProposalReviewer` and `ProposalSubmitter` are both implemented by `GatewayService`. Keep one gateway type that consumers depend on.
- **Server view interfaces that exist only so route tests can mock services:** `AuditViews`, `CaseActions`, `CaseReader`, `DemoBatchLoader`, `EvalViews`, `LedgerViews`, `OverviewReader`. Routes take the service classes; route tests pass `vi.fn` mocks typed from the classes (`Pick<CaseQueryService, 'list'>` in the test only, or a mock built like the store mocks).

### 2. Group files by concept

- **`contract/`** (45 files, 26 of them 15 lines or fewer): one file per topic where the topic is small. For example `contract/cases/` (`caseStatus`, `caseRoute`, `fixAction`, `auditDecision`) becomes `caseEnums.ts` plus `evidenceBundle.ts`; `contract/gateway/` becomes `proposal.ts` (with confidence, source, status), `policyDecision.ts` (with block code and approvals required) and `approvalDecision.ts` merged into one of them; `contract/rails/` becomes `reasonCodes.ts` (all three reason-code files) plus `party.ts` and `railName.ts` merged. The API schemas in `contract/api/` stay one file per resource.
- **Errors** live in the file of the concept that throws them or in one `<module>Errors.ts` per module (`caseNotOpenableError.ts`, `invalidCaseTransitionError.ts`, `toolInputError.ts`, `llmErrors.ts` merge).
- **Tiny `src/` files** merge into their concept's file: for example `caseLimits.ts`, `railCurrency.ts`, `accountRole.ts`, `failureEventTypes.ts`, `ledgerKey.ts`, `fallbackCause.ts`, `gatewayAuditEvents.ts`, `stablecoinConfirmations.ts`, `sanctionsMatchThreshold.ts`, `caseProcessorPolling.ts`. The full list is the output of the measurement script below; a file stays alone only if it is a concept of its own.
- **Barrels:** keep an `index.ts` only for a module whose outside users import several things from it. Remove the rest, so imports point at the concept file.
- **`app/`:** small components in their own files are normal for React and stay. Merge only the label and filter helpers (`roleLabels.ts`, `caseLabels.ts`, `ledgerLabels.ts`, `auditFilters.ts`, `caseFilters.ts`) where they serve one screen.

### 3. Pure logic out of services, unit-tested

The new testing layers in `CLAUDE.md` apply. Targets, with current unit coverage:

- `src/gateway/proposalDecisions.ts` (2%) and `proposalSubmission.ts` (2%): extract the decisions (which outcome for which proposal, case status and approvals) as pure functions, unit-test them table-driven, keep the transaction code thin and integration-tested.
- `src/gateway/railAccounts.ts` (17%), `gatewayService.ts` (13%): same treatment, or fold into the gateway class if no logic is left.
- `src/case-processor/caseQueue.ts` (0%): SQL only, so integration-tested; make sure it is excluded from unit coverage like the repositories.

Target: gateway unit coverage at the project's 80% without counting repositories.

### 4. Union tags: one object per concept

Convert the 51 per-variant constants to one `as const` tag object per concept file (`ProposalOutcomeType.ApprovalRecorded`), as `docs/coding-style.md` describes. A codemod over the TypeScript checker does it safely (the earlier tag refactor used one; reuse the approach). Stored and transmitted values don't change.

### 4b. UI: named components only

Pages and feature components in `app/` render about 236 raw HTML elements across 49 files. The rule in `app/CLAUDE.md` is that raw elements live only in `app/components/primitives/` (Button, Text, Heading, Stack, Box, DataTable, Field and the like, each choosing the right semantic element), and everything else is composed from named components. Move the existing layout pieces (`Stack`, `Panel` where it is only a box) into the primitives, add the missing ones, replace the raw markup, then make lint reject any lowercase JSX tag in `app/` outside the primitives (the root layout may render only `html` and `body`). No visual or behavior change: same DOM semantics, same CSS, same text, and the Playwright path still passes.

### 5. Open correctness and design points

These are decisions, not mechanical changes. Raise each with the human before changing it.

- **Open-case budget is check-then-write without a lock** (`src/server/services/openCaseBudget.ts`, documented as "can overshoot slightly"). It breaks the new rule in `CLAUDE.md`. Options: an advisory lock around check and insert, or accept it and record it in `docs/decisions.md`.
- **`CaseViewRepository` owner:** decided in R5. It moved from `gateway` to `src/server/services/`, its only reader (the gateway never used it); moving it to `cases` would have had `cases` read the gateway's proposal and approval tables.
- **Test-only upward imports:** three pseudonym tests and `caseAgent.test.ts` import `detokenizeProposal` from `gateway`. Move those tests to `gateway` or test through the public API.
- **Small duplicates:** `PERCENT = 100` (4 files), `MAX_DISPLAY_NAME_LENGTH` (2), repeated local `inputSchema`s in agent tools.

## Order

Mostly sequential, following the rule in `CLAUDE.md` (How work is run): this refactor keeps crossing module boundaries (renaming `contract/` imports everywhere, removing interfaces whose consumers live in other modules), so parallel agents would mostly produce merge conflicts. Only the leaf modules, whose changes stay inside them, run in parallel. Every step is reviewed by a fresh agent with `review-invariants` before it is committed.

| Wave | Tasks (one per module, all phases that apply) | How |
|---|---|---|
| R0 | Baseline: run every gate including integration and e2e, record the measurements below | Sequential |
| R1 | `contract/` merges, plus the tag codemod (phase 4) over the whole repo | Sequential, one pass |
| R2 | `ledger`, `rails`, `screening`, `pseudonym` | Parallel, 2 to 3 agents in worktrees (`orchestrate` skill) |
| R3 | `payments`, `cases`, `rules`, `agent` | Sequential |
| R3b | `app/` named components (phase 4b) | In parallel with R3: it owns only `app/` and the lint config |
| R4 | `gateway` (largest, phase 3 included), then `evals` | Sequential |
| R5 | `case-processor`, `server`, `auth`, `app/` | Sequential |
| R6 | Phase 5 decisions with the human; remeasure; update `docs/decisions.md` section 15 and the module READMEs; archive this plan | Sequential |

## Done when

- Every gate passes, including integration and the Playwright path, after each wave.
- Interfaces with methods: only those in the "keep" table, plus any kept with a written reason.
- No `src/` or `contract/` file of 15 lines or fewer, except a concept that stands alone (a branded id, the clock).
- No per-variant tag constants are left.
- Gateway unit coverage is at least 80% excluding repositories.
- The measurements show the file count down by roughly a third, and a reviewer can follow one feature (approve a proposal) through fewer files than today.

## Measurement

Rerun at R0 and R6 and record the numbers in this file:

```bash
# Source files, and src/ + contract/ files with 15 or fewer non-blank lines
find src contract app -name '*.ts' -o -name '*.tsx' | grep -v __tests__ | grep -v '\.d\.ts' | wc -l
for f in $(find src contract -name '*.ts' | grep -v __tests__ | grep -v src/testing); do [ "$(grep -c . "$f")" -le 15 ] && echo "$f"; done | wc -l

# Per-variant tag constants
grep -rEc "^export const [A-Z]\w+ = '[a-z]\w+'$" src contract app | awk -F: '{s+=$2} END {print s}'

# Gateway unit coverage
npm run test:coverage 2>&1 | grep -E 'src/gateway '
```

## Progress

**Open decisions for the human** (everything else is done):

1. Gateway unit coverage: exclude the three integration-tested orchestration classes from unit coverage, like the repositories, or drop the 80% gateway target.
2. Open-case budget: add an advisory lock around check and insert, or accept the small overshoot and record it in `docs/decisions.md` (phase 5).
3. Front-end primitives: `docs/_frontend-review.md` recommends shrinking `app/components/primitives/` to a small kit and narrowing the lint rule.
4. The correctness and product items in `docs/_architecture-review.md` (approval targeting, screening at creation, the real-model eval run, deploying).

- **R0** done: baseline recorded below.
- **R1, `contract/` merges** done: 55 files to 34.
- **R2** done: `rails` and `ledger` 19 files to 10, `screening` 9 to 5, `pseudonym` 17 to 12; no interfaces needed removing in these leaf modules.
- **R3** done: `payments` 28 source files to 16, `cases` 16 to 9, `rules` 3 to 1, `agent` 30 to 15. Removed `PaymentRecoverer`, `CreatedPaymentSubmitter`, `RailEventReplayer`, `AuditLogWriter`, `CustomerReplyRecorder`, `ChainTransferReader`, `TransferSource`; added a shared `PaymentStore` contract suite; three case rules moved out of repositories into unit-tested pure functions; dead `SimChainReader` and `requestProposal` deleted. Prompts, tool definitions and scripted eval scores unchanged.
- **R5** done: `case-processor` 9 source files to 6, `server` 34 to 29, `auth` 5 to 3. Removed the seven server view interfaces (routes take the service classes; route tests build typed mocks with a test-only `mockService` helper), the case-processor role slices (`CaseEscalator`, `CaseEscalation`, `CaseLookup`, `CaseProposer`, `CaseWork`), `CaseBudget` and `CreatedPaymentSender`. Kept `CaseQueue` and `ShutdownProcess` (mocked by unit tests of real branching, and the OS process), `InFlightPayments` (the open-case budget, the LLM-spend cap, is unit-tested against it; the plan's "no mock" premise was wrong) and `CaseViewReader`. `CaseViewRepository` moved to `server`. One `withTimeout`; `PERCENT` and `MAX_DISPLAY_NAME_LENGTH` have one owner each. `escalatingCaseRouter` moved next to the only test that uses it.
- **R6** done, except the decisions below: measurements recorded in the table at the end; `docs/decisions.md` section 15 updated. The plan stays open (not archived) until the human settles the open decisions.
- **R4** done: `gateway` (with `policy/`) 25 source files to 14, `evals` 34 to 20. `ProposalReviewer` and `ProposalSubmitter` became one `Gateway` interface (kept because `GatewayService` has private members and three services with real branching unit-test against `MockGateway`); `ResendPaymentCreator` and `EvalProposer` removed; `AgentProvider`, `EvalRunStore` and, until R5, `CaseViewReader` kept. The gateway's decisions (`gatewayDecisions.ts`) and fix planning (`fixPlan.ts`) are pure and table-tested; the lock-and-write classes only orchestrate. Gateway unit coverage 42% to 58%: the rest is the three orchestration classes, integration-tested by design (without them the gateway is about 96%). Decision for the human: exclude those classes from unit coverage, like the repositories, or drop the 80% gateway target. The `detokenizeProposal` tests moved from `pseudonym` into `gateway`. Scripted eval scores unchanged.
- **R3b** done: `app/` builds pages from named primitives (258 raw elements to 0 outside `app/components/primitives/`); lint rejects any lowercase JSX tag elsewhere. A pixel comparison of six pages before and after showed no difference.
- **Rule conflict resolved:** only mocks with behavior of their own (in-memory stores) need the shared contract suite; `vi.fn` stubs such as `MockCaseStore` state each return value in the test and need none. `CLAUDE.md`, `TESTING.md` and the `review-invariants` skill say so.
- **R1, phase 4 (union tags)** done: 51 per-variant constants became 19 tag objects (one per file of variants); type imports in `src/`, `contract/` and `scripts/` are now enforced as separate `import type` lines by lint.

## Baseline (R0, 2026-12-01, commit 35b9735)

All gates pass: build, 991 unit tests, lint with the cycle check, format, type-check, 157 integration tests, 2 Playwright tests.

| Measure (from the commands above) | R0 | R6 |
|---|---|---|
| Source files | 404 | 307 |
| `src/` + `contract/` files with 15 or fewer non-blank lines | 80 | 17 (barrels, the clock, the logger, the db client, three small API schema files) |
| Per-variant tag constants (tests included) | 55 | 0 (the command still matches 4 ordinary constants) |
| `src/gateway` unit statement coverage | 29.5% | 57.9% (about 96% without the three integration-tested orchestration classes) |

The counts in "Why" came from a slightly different script; this table is the reference for R6.
