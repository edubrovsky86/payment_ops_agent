# Testing

## What a change needs

- **New or changed behaviour comes with the test that would catch it breaking.** A fix starts with a test that fails without it.
- **New units get their own tests, even when a refactor created them.** A function with its own branches or edge values is unit-tested directly. A new boundary between parts (a port, an adapter, a new caller of a repository) gets a test of what crosses it: inputs, results and errors.
- **Only a pure move or rename needs no new test.** The existing tests must pass unchanged.

Each kind of code is tested at its own level:

- **Pure logic** (decisions, money math, transitions) is pulled out of services and unit-tested without mocks. Try this first.
- **Services** with real branching over stored data (error paths, retries, replays) are unit-tested with a mock store.
- **Repositories** (SQL, constraints, locks, triggers) get integration tests against Postgres only.
- **UI components** are tested through their stories (below).

## Where tests live

- **Unit tests:** `__tests__/` next to the code (`npm test`).
- **Integration tests:** `tests/integration/<module>/`, against real Postgres (`npm run test:integ`, needs `DATABASE_URL` and migrated tables).
- **Component stories:** next to each component (`CaseTable.stories.tsx`), run in Chromium (`npm run test:stories`).
- **Playwright demo path:** `tests/e2e/`, with an axe scan on every page (`npm run test:e2e`). It runs on its own database, `payment_ops_e2e` on the `DATABASE_URL` server, dropped and recreated every run, so it never fills the development database. Run one at a time: a second run drops the first one's database.
- **Test behavior through a module's public functions:** one test file per behavior area, not per tiny file.

## Structure

The top-level `describe` names the function or class, nested `describe`s group scenarios, and `it` says what happens, without "should":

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

- Test doubles are called mocks (`MockRail`, `MockCaseStore`). Shared ones live in `src/testing/mocks/`; one used by a single module lives in its `__tests__/`.
- **A mock with behavior of its own** (an in-memory store such as `MockLedger` or `MockPaymentStore`) **passes the same contract suite as the real implementation** (`src/testing/mocks/contracts/`). A `vi.fn` stub needs none: each test states what it returns.
- `vi.fn` store mocks throw on every method a test didn't set up.
- The LLM, the rails and the clock are always mocked in unit tests. Real model calls happen only in evals.

## Assertions

- **Assert on whole objects** with `toStrictEqual`; `toBe` only for primitives and identity.
- **Assert on observable results** (balances, entries, statuses, outcomes, thrown error class and message), not on which internal function was called.
- **Batch assertions on one expensive setup into one test.** Keep separate tests for distinct behaviors, error paths and inputs.
- Cover the failure paths, not only the happy path.

## UI components: stories

A component's tests are its stories. Each story renders in a real browser, runs its `play` function, and fails on any axe violation (`a11y: { test: 'error' }`). Every story runs in both colour schemes (the `stories` and `stories-dark` projects).

- **A story for what a user sees, a `*.test.ts` for logic.** Each visible state is a story (variants, empty, error, disabled, busy). Behaviour is a `play` function that acts and asserts through roles and labels, as a user would. Pure logic (reducers, form values, filters, labels) is a plain function with a unit test in `__tests__/`. A thin Server Component that only fetches gets no story; the component it renders does.
- **Every width from 320px to 2560px:** no sideways scroll, nothing cut off or overlapping. `tests/e2e/responsive.spec.ts` catches sideways scroll on every page; look at a UI change at phone, tablet and desktop widths for the rest. A component whose layout changes with width gets a phone story (`globals: { viewport: { value: 'mobile1' } }`, as `AppShell`'s `Phone`).
- **Mock API calls per story** with `parameters: mockApiClient({ ... })` (`.storybook/mockApiClient.ts`). An unmocked call rejects and names the method.
- **Reset spies and held promises in `beforeEach`.** A spy is declared at module level (`parameters` need it), and each story that uses it resets it and sets its answer in `beforeEach`:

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

  To check a pending state, `beforeEach` sets an implementation that keeps the promise's `resolve`, and `play` calls it after the check.

- **Build fixtures from the `contract/` types** (money as `bigint`), never hand-typed JSON. One shared through the contract lives in `contract/**/__tests__/` as `*Fixture.ts`; one used by a single feature lives next to it as `*Data.ts`.

## Payments, the ledger and the gateway

- **Integration tests on real Postgres** for what a mock can't check: constraints, triggers, idempotency keys, locks and concurrency (racing claimers, a replayed rail event).
- **Property tests (fast-check) for invariants:** entries sum to zero, a replayed idempotency key posts once, suspense returns to zero once every case is closed.
- **Tests are independent:** each creates its own data.
- **Express routes** are tested with supertest against `createApp(...)` built with mocks: status codes, 401 and 403, Zod validation errors.

## Coverage

At least 80% unit coverage (`npm run test:coverage`). The exclusions are listed in `vitest.config.ts`: tests, mocks, generated code, entry points, and code that only integration tests can check (repositories, `CaseQueue`, the gateway's orchestration classes). Those classes only lock, read and write around pure decisions; a new rule goes into the pure decisions, not onto that list.
