# cases
Contracts of the case queue: `caseOpener.ts`: `CaseOpener` (opens the case of a failed payment, idempotent); `caseRouter.ts`: `CaseRouter` (routes one claimed case), with `ClaimedCase` and `CaseRouteOutcome`. The state machine, evidence builder and audit log come with T2.x; the mocks are `testing/mocks/mockCaseOpener.ts` and `mockCaseRouter.ts`. Depends on: types.
