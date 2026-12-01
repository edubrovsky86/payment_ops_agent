# Coding style

Conventions that lint and Prettier can't check, with examples. The rules themselves are in `CLAUDE.md`; formatting, imports, naming of private members, return types and magic literals are enforced by tools.

## Files

- **Group by concept.** A file holds one concept: a type, its Zod schema, its errors and the functions that work on it can share it. Split when a file covers two concepts or passes about 300 lines. A new file is for a new concept, not for each function, constant or error.
- **Names say what is inside** and are unique across the repo: `paymentLifecycle.ts`, `reasonCodes.ts`, never `types.ts`, `constants.ts`, `utils.ts` or `helpers.ts`. Files are camelCase, React components PascalCase (`CaseTable.tsx`), directories lowercase kebab-case (`case-processor`). `index.ts` only re-exports.
- **Top-down order.** Exported entry points first, then helpers in the order they are used.
- **Blank lines separate the logical steps of a function** (setup, each distinct action, the return). Related lines stay together.

```typescript
// One concept, one file: the payment lifecycle owns its states, schema, error and transitions.
export const PaymentStatus = { Created: 'created', Settled: 'settled', Failed: 'failed' } as const
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus]
export const paymentStatusSchema = z.enum(PaymentStatus)

export class InvalidPaymentTransitionError extends AppError { ... }

export function nextStatus(current: PaymentStatus, event: PaymentEvent): PaymentStatus { ... }
```

## Discriminated unions

The `type` tag names the variant (the interface name with a lowercase first letter). Tags come from **one `as const` object per concept**: the file that declares a group of related variants exports one object holding all their tags (`ProposalOutcomeType`), the same convention as statuses. Its keys are the interface names (`ProposalOutcomeType.ApprovalRecorded`), so a tag leads straight to its interface. A variant can belong to several unions (`ProposalInvalidated` answers approvals, rejections and dry runs), so the object belongs to the variants' file, not to one union. Code never retypes the string; lint rejects string literals as tags, `case` labels and `===` operands.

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

An exhaustive `switch` ends with `default: return assertNever(x)` (from `src/errors`, or `contract/errors/appErrors` in `app/`), and nothing else: a new variant then fails to compile where it is unhandled, and a bad value that slips past the types throws an `UnreachableError` naming it. Lint rejects `x satisfies never`, which returns `undefined` at runtime. `UnreachableError` itself is for other "cannot happen" checks, such as a lookup the data guarantees.

A variant that shares a union with variants of other concepts (`OpenProposal | DetokenizeFailure`) still needs its tag; it goes in its file's tag object, not an object of its own. A file that declares a single union names the object after it. Unions of inline object types (outcomes, reducer states and events in `app/`) follow the same pattern: `DemoBatchOutcomeType = { Idle: 'idle', Loaded: 'loaded', ... } as const`.

## Variant classes

A component with variants maps each variant to its complete Tailwind class string in one `as const` object, and the variant type comes from its keys. Tailwind finds classes by scanning the source, so a class built by concatenation (`` `text-${tone}-fg` ``) is never generated. The map's name ends in `_CLASS`, which the Tailwind lint checks like a `className`.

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

- **Document an export when its name doesn't say it all:** what it guarantees, what it throws, units, why a value was chosen. Skip filler that restates the name (`/** The case with this id. */`).
- Business thresholds get a comment saying why the value was chosen.
- `@param` and `@returns` only when they add something; `@throws` for domain errors a caller should handle.
- Comments describe the code as it is: no "new", "improved" or history.

```typescript
/** Two approvals above this amount: a single reviewer can approve routine returns, not large ones. */
export const DUAL_APPROVAL_THRESHOLD_MINOR_UNITS = 500_000n
```

## Docs

- Say each thing once, and lead with the rule or the answer.
- Keep the why and the accepted limits; a reader who doesn't see them may undo a deliberate choice.
- No recaps, no restating what the code or another doc already says (link to it), no hedging.
