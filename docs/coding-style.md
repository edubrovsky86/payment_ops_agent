# Coding style

Conventions lint and Prettier can't check. The rules themselves are in `AGENTS.md`.

## Files

- **One concept per file:** a type, its Zod schema, its errors and its functions. Split at two concepts or about 300 lines.
- **Names say what is inside** and are unique across the repo (`paymentLifecycle.ts`, never `types.ts`, `constants.ts`, `utils.ts`, `helpers.ts`). Files are camelCase, components PascalCase (`CaseTable.tsx`), directories kebab-case (`case-processor`). `index.ts` only re-exports.
- **Top-down order:** exported entry points first, then helpers in the order they are used.
- **Blank lines separate a function's logical steps** (setup, each action, the return).

```typescript
// One concept, one file: the payment lifecycle owns its states, schema, error and transitions.
export const PaymentStatus = { Created: 'created', Settled: 'settled', Failed: 'failed' } as const
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus]
export const paymentStatusSchema = z.enum(PaymentStatus)

export class InvalidPaymentTransitionError extends AppError { ... }

export function nextStatus(current: PaymentStatus, event: PaymentEvent): PaymentStatus { ... }
```

## Discriminated unions

The `type` tag is the interface name with a lowercase first letter. The file that declares a group of variants exports **one `as const` object** with all their tags, keyed by interface name (`ProposalOutcomeType.ApprovalRecorded`), so a tag leads straight to its interface. The object belongs to the variants' file, not to a union, because a variant can belong to several unions. A file that declares a single union names the object after it. Inline object unions in `app/` follow the same pattern (`DemoBatchOutcomeType = { Idle: 'idle', Loaded: 'loaded', ... } as const`).

```typescript
export const TransferEventType = { TransferSettled: 'transferSettled', TransferRejected: 'transferRejected' } as const

/** The rail settled the transfer. */
export interface TransferSettled {
  readonly type: typeof TransferEventType.TransferSettled
  readonly paymentId: PaymentId
}

/** The rail rejected the transfer. */
export interface TransferRejected {
  readonly type: typeof TransferEventType.TransferRejected
  readonly paymentId: PaymentId
  readonly reasonCode: ReasonCode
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

An exhaustive `switch` ends with `default: return assertNever(x)` (from `src/errors`, or `contract/errors/appErrors` in `app/`). A new variant then fails to compile where it is unhandled, and a bad value that slips past the types throws an `UnreachableError`. Use `UnreachableError` directly for other "cannot happen" checks, such as a lookup the data guarantees.

## Lookup tables

A table with one entry per member of a union is annotated, so a missing entry or a wrong value fails to compile at the table and nothing can reassign an entry: `const RAIL_CURRENCY: Readonly<Record<RailName, Currency>> = { ... }`. Use `as const` only when the keys or values are themselves used as types (`keyof typeof PAYERS`, the `_CLASS` maps below). `satisfies` stays for Storybook's `meta`, whose exact type `StoryObj<typeof meta>` reads.

## Variant classes

A component maps each variant to its complete Tailwind class string in one `as const` object named `*_CLASS`, and takes the variant type from its keys. Tailwind finds classes by scanning the source, so a concatenated class (`` `text-${tone}-fg` ``) is never generated. Lint checks `*_CLASS` maps like a `className`.

```tsx
const BADGE_TONE_CLASS = {
  neutral: 'bg-neutral-subtle font-semibold text-neutral-fg',
  danger: 'bg-danger-subtle font-semibold text-danger-fg',
  outline: 'border border-border',
} as const

export type BadgeTone = keyof typeof BADGE_TONE_CLASS

<span className={cn('rounded-full px-3 py-1 text-sm', BADGE_TONE_CLASS[tone], className)} />
```

## TSDoc

- **Document an export when its name doesn't say it all:** guarantees, errors thrown, units, why a value was chosen. No filler (`/** The case with this id. */`).
- Business thresholds say why the value was chosen.
- `@param` and `@returns` only when they add something; `@throws` for domain errors a caller should handle.
- Describe the code as it is: no "new", "improved" or history.

```typescript
/** Two approvals above this amount: a single reviewer can approve routine returns, not large ones. */
export const DUAL_APPROVAL_THRESHOLD_MINOR_UNITS = 500_000n
```

## Docs

- Say each thing once, and lead with the rule or the answer.
- Keep the why and the accepted limits; without them a reader may undo a deliberate choice.
- No recaps, no hedging, no restating what the code or another doc says (link to it).
