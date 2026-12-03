# Coding style

What is specific to this codebase. The rules are in `AGENTS.md`. The general TypeScript conventions (one concept per file, bottom-up order, tag objects, lookup tables, TSDoc) are the author's global style guide; lint enforces the order (`no-use-before-define`).

## Layout

No `index.ts` barrels. A module with several flows is organised by flow: its top level holds the shared model (records, store interface, errors, state machine), each flow gets a folder with its entry point, named `*Service.ts`, and the files only it uses (`payments/creation/paymentService.ts`), and parts the flows share get a topic folder (`payments/postings/`, `payments/store/`). For such modules this replaces the global guide's "top level shows its entry points"; a module with one flow keeps its entry points at the top and its sub-topics in folders. `no-deep-imports` (dependency-cruiser) lets other `src/` modules import a top-level file, a flow's `*Service.ts`, or a file listed in `PUBLIC_SUBFOLDER_FILES` in `.dependency-cruiser.mjs`; composition roots (`*Wiring.ts`, `*Main.ts`), tests, `src/testing/` and `src/evals/` may reach anywhere. `app/components/` is a shared library: every file in it, sub-folders included, may be imported.

## Discriminated unions

Each variants file exports one `as const` tag object keyed by interface name, and the union comes from it. Inline object unions in `app/` follow the same pattern (`DemoBatchOutcomeType = { Idle: 'idle', Loaded: 'loaded', ... } as const`). Lint rejects string literals as tags, `case` labels and `===` operands.

```typescript
export const TransferEventType = { TransferSettled: 'transferSettled', TransferRejected: 'transferRejected' } as const

/** The rail settled the transfer. */
export interface TransferSettled {
  readonly type: typeof TransferEventType.TransferSettled
  readonly paymentId: PaymentId
}

switch (event.type) {
  case TransferEventType.TransferSettled:
    return settle(event)
  case TransferEventType.TransferRejected:
    return reject(event.reasonCode)
  default:
    return assertNever(event)
}
```

`assertNever` comes from `contract/errors/appErrors`, in `src/` and `app/` alike. Use `UnreachableError` directly for other "cannot happen" checks, such as a lookup the data guarantees.

## Variant classes

A component maps each variant to its complete Tailwind class string in one `as const` object named `*_CLASS`, and takes the variant type from its keys. Tailwind finds classes by scanning the source, so a concatenated class (`` `text-${tone}-fg` ``) is never generated. Lint checks `*_CLASS` maps like a `className`.

```tsx
const BADGE_TONE_CLASS = {
  neutral: 'bg-neutral-subtle font-semibold text-neutral-fg',
  danger: 'bg-danger-subtle font-semibold text-danger-fg',
  outline: 'border border-border',
} as const

export type BadgeTone = keyof typeof BADGE_TONE_CLASS
```
