# types
What nearly every module needs and no single module owns, with no related code elsewhere to live next to:

- `entityIds.ts`: the branded ids (`AccountId`, `PaymentId`, `CaseId`, `TransactionId`, `ProposalId`, `RailEventId`) and their Zod schemas. About ten modules pass them to each other, and a brand only works if every module uses the same one.
- `clock.ts`: the `Clock` interface and `createSystemClock()`. Rails, payments, cases, the server and the mocks all take an injected clock, and none of them owns time.

Everything else that used to be here lives with its owner: payments (`payment.ts`, `paymentStatus.ts`), cases (`evidenceBundle.ts`, `caseRoute.ts`, `fixAction.ts`), gateway (`proposal.ts`, `confidence.ts`), auth (`role.ts`), rails (`party.ts`). Money is in `src/money/`. Entry point: `index.ts`. Depends on: zod.
