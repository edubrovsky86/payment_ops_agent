# Testing

How tests are organized and written in this project. The three test layers (pure logic, services with a mock store, repositories against Postgres) are in `CLAUDE.md`.

## Where tests live

- **Unit tests** sit next to the code in `__tests__/` (`src/ledger/__tests__/ledgerEntries.test.ts`). Run with `npm test`.
- **Integration tests** run against a real Postgres in `tests/integration/<module>/`. Run with `npm run test:integ` (needs `DATABASE_URL` and migrated tables).
- **Component stories** sit next to each UI component (`CaseTable.stories.tsx`) and run as tests in Chromium. Run with `npm run test:stories`.
- **The Playwright demo path** is in `tests/e2e/`. It runs an axe scan on every page it visits. Run with `npm run test:e2e`.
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

## UI components: stories

A component's tests are its Storybook stories. The Storybook Vitest addon renders every story in a real browser, runs its `play` function, and fails the story on any axe violation (the a11y addon with `a11y: { test: 'error' }`). Every story runs twice, once in each colour scheme (the `stories` and `stories-dark` projects), so the contrast of both sets of tokens is checked.

- **A story for what a user sees, a `*.test.ts` for logic.** Each visible state of a component is a story (variants, empty, error, disabled, busy). Behaviour is a `play` function that acts and asserts through roles and labels as a user would: Reject stays disabled until a note is typed, the status says the decision was recorded, the API got the trimmed note. Pure logic the component uses (reducers, form values, filters, labels) is a plain function with a `*.test.ts` unit test in `__tests__/`. A thin Server Component that only fetches gets no story; the component it renders does.
- **Every width is tested**, from a 320px phone to a 2560px monitor: no page scrolls sideways, and nothing is cut off or overlaps. `tests/e2e/responsive.spec.ts` visits every page at 320, 390, 768, 1280 and 2560px and fails when one is wider than the screen. A component whose layout changes with width gets a story at the phone viewport (`globals: { viewport: { value: 'mobile1' } }`, 320px), as `AppShell`'s `Phone` story does; the Storybook toolbar has the phone, tablet and desktop presets for checking by hand. The test catches sideways scroll, not ugliness, so look at a UI change at those widths too.
- **API calls are mocked per story** with `parameters: mockApiClient({ ... })` (`.storybook/mockApiClient.ts`). A call the story didn't mock rejects and names the method, so no story reaches the network.
- **Spies and held promises are reset in `beforeEach`.** A spy a `play` function checks is declared at module level, because `parameters` need it, but each story that uses it resets it and sets its answer in `beforeEach`, so stories never share call state:

  ```typescript
  export const Rejecting: Story = {
    parameters: mockApiClient({ rejectCase: rejectSpy }),
    beforeEach: () => {
      rejectSpy.mockReset()
      rejectSpy.mockResolvedValue(closed)
    },
    play: async ({ canvas, userEvent }) => { ... },
  }
  ```

  A story that checks a pending state holds the call the same way: its `beforeEach` sets an implementation that keeps the promise's `resolve`, and the `play` function calls it after checking the pending state.
- **Fixtures are built from the `contract/` types** (money as `bigint` minor units), never hand-typed JSON. A fixture shared through the contract lives in `contract/**/__tests__/` and is named `*Fixture.ts` (`evalRunFixture.ts`). A fixture used by one feature lives next to it and is named `*Data.ts` (`caseDetailData.ts`).

## Payments, the ledger and the gateway

- **Integration tests use real Postgres** for what a mock can't check: constraints, triggers, idempotency keys, locks and concurrency (two racing claimers, a replayed rail event).
- **Property tests (fast-check) for invariants:** entries always sum to zero, a replayed idempotency key posts once, suspense returns to zero once every case is closed.
- **Tests are independent.** Each creates its own data and shares no state.
- **Express routes** are tested with supertest against `createApp(...)` built with mocks: status codes, 401 and 403, Zod validation errors.

## Coverage

At least 80% unit-test coverage, enforced by `npm run test:coverage`. Excluded: test files, generated code (`src/db/schema.ts`), `src/testing/mocks/`, repositories (`*Repository.ts`), and the gateway's orchestration classes (`GatewayService`, `ProposalSubmission`, `ProposalDecisions`), which lock, read and write around pure decisions and hold only guards; integration tests cover these. A new rule goes into the pure decisions, not into these classes. The entry points (`*Main.ts`) and `CaseQueue` (SQL only) are excluded too.
