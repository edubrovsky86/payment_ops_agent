# Code style

How TypeScript in this repo is written and named. The design rules and invariants are in [AGENTS.md](AGENTS.md).

- **The compiler stays at its strictest:** `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `noImplicitOverride` are never turned off.
- **At most one class per file, holding only the class and what it needs**, above it. Anything the class doesn't use (a factory, a builder, a loop) goes to its own file. When the file gets too big, move some or all of what the class needs (helpers, types, constants) to files beside it.
- **Error classes live only in `.errors.ts` files, beside the code that throws them**: named after that file (`openProposal.errors.ts`), or after the domain when several files in the directory throw them (`payment.errors.ts`, `tools.errors.ts`).
- **File order:** imports, then types, interfaces, `as const` objects and constants, then module-level helpers, then the code that uses them. A type derived from a value (`z.infer<typeof schema>`, `(typeof X)[keyof typeof X]`, a story's `StoryObj<typeof meta>`) sits right below that value. Named helpers sit at module level, not inside another function, and take what they use as parameters, so the signature says what they use; inline callbacks (`map`, `.then`) and a React component's event handlers are fine.
- **Define things where they are first needed, in the smallest file of their domain**, never in a big shared file. A file of only types is a last resort, for types no single file owns (an interface several modules use, such as `ledger/ledger.types.ts`, or the `contract/` shared by `app/` and `src/`) or whose owner its own helpers import, where defining them there would make an import loop (`decisions/decisionOutcome.types.ts`).
- **A file holds one function, or a few that belong together**, with the types and constants only they use. When it also carries types or constants for different functions, each such function moves to a file named after it (`approveBlockedReason.ts`). A tiny helper used by one function stays beside it; one used by several gets its own file. Split at around 300 lines. No big helpers file: a pure group shares a file only when it is one concern (`reviewerChecks.ts`). A long operation keeps its `.service.ts` a thin entry point (`proposalSubmission.ts`).
- **Group a file and the files it is split into in a directory** named for them, with the main file as its entry point (`gateway/proposals/decisions/`: `proposalDecisions.ts`, `reviewerChecks.ts`, `decisionOutcome.types.ts`). A module with several flows has a directory per flow, whose entry point is a `.service.ts` file, and keeps the shared model at its top level (`payments/`, `gateway/`).
- **Each `src/` module's `index.ts` is its public API**: it re-exports only what other modules use, and other modules import only from it (`from '../gateway'`). The module's own files never import their index. Composition roots (`main.ts`, `wiring.ts`), `src/testing/`, `src/evals/`, `db/` scripts and tests may reach in, only for what the index doesn't export. No other barrels. dependency-cruiser enforces this for other `src/` files, and forbids import loops between files or folders.
- **Names:** files and directories are camelCase, React components PascalCase. A file is `<domain>.ts`, `<role>.ts` or `<domain>.<role>.ts`; any other file is named for what it does (`caseProcessorLoop.ts`). The roles are `.service`, `.repository`, `.routes`, `.helpers`, `.errors`, `.types` (types, interfaces, Zod schemas), `.enums` (only `as const` value sets and their unions), `.consts` (other constants); `main.ts` and `wiring.ts` are a module's entry point and composition root; `.test`, `.spec` (Playwright) and `.stories` go on top. Lint enforces names: add a new role here and to the lint rule together. Blank lines separate a function's steps (setup, each action, the return).
- **Ids and amounts are branded** (`contract/ids/entityIds.types.ts`, `MinorUnits`), so a `PaymentId` can't go where a `CaseId` belongs. A new id type gets a branded schema there.
- **Data types have `readonly` fields;** build a changed copy instead of mutating.
- **No `enum`.** Use an `as const` object and the union of its values.
- **States are discriminated unions.** The `type` tag is the interface name with a lowercase first letter, taken from one `as const` object per variants file (`TransferEventType.TransferSettled`). Lint rejects retyped tags and switches that don't end in `return assertNever(x)`.

  ```typescript
  export const TransferEventType = { TransferSettled: 'transferSettled', TransferRejected: 'transferRejected' } as const

  export interface TransferSettled {
    readonly type: typeof TransferEventType.TransferSettled
    readonly paymentId: PaymentId
  }

  export type TransferEvent = TransferSettled | TransferRejected

  switch (event.type) {
    case TransferEventType.TransferSettled:
      return settle(event)
    case TransferEventType.TransferRejected:
      return reject(event.reasonCode)
    default:
      return assertNever(event)
  }
  ```

- **A table with one entry per union member** is typed `Readonly<Record<Union, Value>>`, so a missing entry fails at the table. When its keys or values are also used as types (`keyof typeof X`), use `as const`, adding `satisfies Record<K, V>` where a union already names the keys.
- **TSDoc** says what the name can't: guarantees, units, errors thrown, and why a business threshold has its value. `@param` and `@returns` only when they add something; `@throws` for domain errors a caller should handle. Describe the code as it is: no "new", "improved" or history.
