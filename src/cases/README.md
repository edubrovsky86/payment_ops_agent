# cases
Contracts of the case queue: `CaseOpener` (opens the case of a failed payment, idempotent) and `CaseRouter` (routes one claimed case), with `ClaimedCase` and `CaseRouteOutcome`. The state machine, evidence builder and audit log come with T2.x; the mocks are `testing/mocks/mock-case-opener.ts` and `mock-case-router.ts`. Depends on: types.
