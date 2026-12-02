# File structure plan

Make every module's layout show what it does: entry points at the top level, sub-topics in folders, and no `index.ts` barrels. The rule is in [docs/coding-style.md](../../coding-style.md) (Files). No behavior changes.

## Why

- **12 barrels, mostly bypassed.** `src/payments/index.ts` re-exports 13 files and `contract/payments` with `export *`, yet most importers reach into files directly. Two import paths per export, no real boundary.
- **Flat folders hide structure.** `payments/` (19 files), `gateway/` (16) and `pseudonym/` (13) list entry points, pure rules, repositories and helpers side by side. `server/services/` and `server/routes/` group by layer, so one feature is split across two folders.
- **Nothing enforces a boundary.** `cases/` imports `payments/paymentPartyColumns`, `evals/` imports `payments/boundedAsync`, and production code in `evals/runner/agentProvider.ts` imports `testing/mocks`.

## Rules for every step

- **Behavior-preserving.** No logic edits except moving an export to the file it belongs in. A bug found on the way is reported, not fixed here.
- **Sequential, one commit per step.** Every step crosses module boundaries (renames, shared types), which AGENTS.md runs sequentially.
- **Moves keep history:** `git mv`, then fix imports with a throwaway ts-morph script in the scratchpad (not committed). `npm run type-check` and `npm run lint` find what it misses.
- **Gates per step:** pre-commit (unit, lint, format, type-check, stories), plus `npm run test:integ` for modules with repositories and `npm run test:e2e` for `app/` steps.
- **Docs follow the code** in the same commit: module READMEs, [README.md](../../../README.md) (Directory structure), diagrams that name paths, and paths in `package.json`, `Dockerfile`, `eslint.config.js`, `.github/workflows/evals.yml`, `TESTING.md`, `app/AGENTS.md`, `app/api-client/README.md`, `db/README.md` and the `frontend-review` skill.

## Steps

### 1. Remove the barrels

Rewrite about 200 barrel imports to the defining file, then delete `src/{payments,agent,auth,db,errors,logger,pseudonym,screening}/index.ts`, `src/evals/runner/index.ts`, `src/testing/mocks/index.ts`, `src/testing/mocks/contracts/index.ts` and `contract/api/index.ts` (69 importers in `app/`). `src/errors/index.ts` only re-exports `contract/errors/appErrors`: import that file directly. knip then reports exports that only the barrel kept alive; delete them.

### 2. Boundary lint rule

Add a dependency-cruiser rule: a file in `src/<a>/` may import from `src/<b>/` (b ≠ a) only top-level files (`src/<b>/<file>.ts`, not `src/<b>/<sub>/…`). Allowed to reach in: `*Wiring.ts`, `*Main.ts`, `__tests__/`, `src/testing/`, `src/evals/`. `src/evals/` is exempt too: it is a harness of other modules, and "Run mock evals" uses the mocks on purpose. Start it with `severity: 'warn'` so steps 3–7 can land one at a time, and switch it to `error` in step 8.

Also change `no-folder-cycles`. Today any folder counts, so a top-level entry point importing `payments/rail-events/` while that folder imports `payments/paymentRecord.ts` would fail as a folder cycle. Cycles should count between top-level modules (`src/<module>`), not between a module and its own subfolders. Check that dependency-cruiser can express this before changing the rule.

### 3. Fix the leaks the rule reports (done)

- **evals:** the command, runner, verdict, regression, report and stored-run files moved to the `evals/` top level, `agentProvider`, `fixturePipeline` and `scriptedModel` to `evals/pipeline/`, and `evalRunMapper` from `server/services/` into `evals/` (it reads fixtures and graders). The server now imports only top-level evals files.
- **agent:** `llmClient`, `llmCallLog` and `llmCallRepository` joined `agent/llm/`, which is now the one folder for talking to the model. Its outside importers are wiring, mocks and evals, all exempt.
- **`boundedAsync`** moved from `payments/` to `src/async/`.

### 4. `src/payments/` (done)

Done as below, without `recovery/` and `postings/` (one file each). `AccountRole`, `RAIL_ACCOUNT_SUFFIX` and gateway's rail account directory moved to `ledger/systemAccounts.ts`, and `transferEntries` to `ledger/ledgerEntries.ts`.


```
payments/
  paymentService.ts        create a payment (entry)
  railEventHandler.ts      apply rail events (entry)
  paymentRecovery.ts       resend and replay stuck work (entry)
  paymentRepository.ts     PaymentStore on Postgres (wiring)
  paymentStore.ts  paymentRecord.ts  paymentErrors.ts  paymentLifecycle.ts  caseOpener.ts  paymentPartyColumns.ts
  creation/                paymentRequest.ts, openCaseBudget.ts
  rail-events/             railEvents.ts, railEventPayload.ts
  recovery/                resendPaymentRepository.ts (+ recovery thresholds if split out)
  postings/                paymentPostings.ts
```

`recovery/` and `postings/` end up with one file each, which the rule discourages. If nothing else joins them, keep those files at the top level.

### 5. `src/gateway/`, `src/pseudonym/`, `src/cases/`

```
gateway/
  gatewayService.ts  reversalDesk.ts                     entries
  policy.ts  proposalOutcomes.ts  proposalAuthors.ts     used by server, agent, evals
  proposals/   proposalSubmission, proposalDecisions, proposalDetokenization, proposalRepository, gatewayDecisions
  fixes/       fixPlan, paymentResolutionRepository
  reversals/   reversalPolicy, reversalRequestRepository

pseudonym/
  tokenizeEvidence.ts  tokenMap.ts  tokenFormat.ts  ibanValidation.ts  walletAddress.ts
  detection/  detectSpans, ibanDetector, identifierRunDetector, knownLiteralDetector, spanSearch, textFolding
```

`cases/` (10 files) stays flat: it is near the size limit but holds one topic.

`server/services/caseQueryService.ts` imports `gateway/proposalDecisions` and `gateway/proposalDetokenization`. Expose what it needs from a top-level gateway file, or move the query into `gateway/`.

### 6. `src/server/` by feature, not layer

```
server/
  serverMain.ts  createApp.ts  serverWiring.ts  deliveryTicker.ts  roleAccess.ts
  middleware/   (as now)
  cases/        caseRoutes, caseActionService, caseQueryService, caseViewRepository
  ledger/       ledgerRoutes, ledgerViewService, ledgerReconciliationService, reversalService
  evals/        evalRoutes, evalService
  overview/     overviewRoutes, overviewService
  audit/        auditRoutes, auditViewService
  demo/         demoRoutes, demoBatchService, demoBatchPayments
  paymentRoutes.ts  requestParsing.ts
```

The `server/` folders mirror the UI's routes, so one feature lives in one folder per side. Small folders (`overview/`, `audit/`) are allowed here because the parallel structure is the point.

### 7. `app/` and `src/testing/`

- `app/components/` (16 components, 7 helpers): `shell/` (AppShell, SignedInShell, NavBar, navLinks, LogoutButton, RoleBadge, roleLabels), `states/` (Empty, Error, Loading), `lists/` (FilterSelect, Pager, searchFilters), `labels/` (caseLabels, ledgerLabels, formatTime, accountNumber). MoneyText, StatusBadge and PageHeader stay top level. `ui/` stays as is.
- `app/(signed-in)/cases/components/` (13 components): `queue/` (CaseQueueSection, CaseQueueList, CaseQueueSidebar, CaseTable, CaseFilters, QueueTabs), `detail/` (CaseDetailSection, CaseFacts, FactList, AuditTrail, caseDetailData), `review/` (ActionPanel, DecisionPanel, ProposalEditor, CustomerReplyForm). The route folder's 14 hooks and form files move next to the components that use them (`useProposalEdit`, `proposalForm*`, `buildProposal` → `review/`).
- `app/(signed-in)/ledger/components/`: `accounts/`, `transactions/`, `reversals/`, `checks/`, by its `*Section` files. `evals/components/`: `runs/` (list, run button) and `run/` (one run's detail).
- `*Section.tsx` files are the route's entry points: they stay at the `components/` top level.
- `src/testing/mocks/` stays flat (one mock per port, names say it all), minus the barrels.

### 8. Close

- Switch the boundary rule to `error` and add it to the lint list in AGENTS.md.
- Update README.md (Directory structure) and the module READMEs.
- Move this folder to `docs/archive/<start date>-file-structure/`.

## Done when

- No `index.ts` outside what a tool requires (none expected).
- The boundary rule is at `error`, and lint, type-check, unit, story, integration and Playwright tests pass.
- In every module, `ls` shows its entry points at the top level and its sub-topics as folders.
