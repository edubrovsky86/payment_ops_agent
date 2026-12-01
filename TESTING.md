# Testing

How tests are organized and written in this project. The three test layers (pure logic, services with a mock store, repositories against Postgres) are in `CLAUDE.md`.

## Where tests live

- **Unit tests** sit next to the code in `__tests__/` (`src/ledger/__tests__/ledgerEntries.test.ts`). Run with `npm test`.
- **Integration tests** run against a real Postgres in `tests/integration/<module>/`. Run with `npm run test:integ` (needs `DATABASE_URL` and migrated tables).
- **The Playwright demo path** is in `tests/e2e/`. Run with `npm run test:e2e`.
- **Test behavior through a module's public functions.** One test file per behavior area, not one per tiny file.

## Structure

The top-level `describe` names the function or class, nested `describe`s group scenarios, and `it` names say what happens, without "should":

```typescript
describe('postTransaction', () => {
  describe('when the entries do not balance', () => {
    it('throws UnbalancedTransactionError and posts nothing', async () => {
      // ...
    })
  })
})
```

## Mocks

- Test doubles are called mocks (`MockRail`, `MockCaseStore`). Shared ones live in `src/testing/mocks/`; a mock used by one module's tests lives in that module's `__tests__/`.
- **A mock with behavior of its own** (an in-memory implementation such as `MockLedger` or `MockPaymentStore`) **passes the same contract suite as the real implementation** (`src/testing/mocks/contracts/`), so a test built on it can't pass on behavior the real thing lacks. A `vi.fn` stub has no behavior to check: each test states what it returns, so it needs no contract suite.
- The `vi.fn` store mocks throw on every method a test did not set up, so a test states exactly what it expects to be called.
- The LLM, the rails and the clock are always mocked in unit tests. Real model calls happen only in evals.

## Assertions

- **Assert on whole objects** with `toStrictEqual`, not property by property. It catches missing and extra fields in one assertion. Use `toBe` only for primitives and identity.
- **Assert on observable results** (balances, posted entries, statuses, returned outcomes, thrown error class and message), not on which internal function was called.
- **Batch assertions on one expensive setup into one test.** Keep separate tests for distinct behaviors, error paths and inputs.
- Cover the failure paths, not only the happy path.

## Payments, the ledger and the gateway

- **Integration tests use real Postgres** for what a mock can't check: constraints, triggers, idempotency keys, locks and concurrency (two racing claimers, a replayed rail event).
- **Property tests (fast-check) for invariants:** entries always sum to zero, a replayed idempotency key posts once, suspense returns to zero once every case is closed.
- **Tests are independent.** Each creates its own data and shares no state.
- **Express routes** are tested with supertest against `createApp(...)` built with mocks: status codes, 401 and 403, Zod validation errors.

## Coverage

At least 80% unit-test coverage, enforced by `npm run test:coverage`. Excluded: test files, generated code (`src/db/schema.ts`), `src/testing/mocks/`, repositories (`*Repository.ts`), and the gateway's orchestration classes (`GatewayService`, `ProposalSubmission`, `ProposalDecisions`), which lock, read and write around pure decisions and hold only guards; integration tests cover these. A new rule goes into the pure decisions, not into these classes. The entry points (`*Main.ts`) and `CaseQueue` (SQL only) are excluded too.
