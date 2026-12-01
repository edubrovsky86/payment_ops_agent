# Coding style

Conventions that lint and Prettier can't check, with examples. The rules themselves are in `CLAUDE.md`; formatting, imports, naming of private members, return types and magic literals are enforced by tools.

## Files

- **Group by concept.** A file holds one concept: a type, its Zod schema, its errors and the functions that work on it can share it. Split when a file covers two concepts or passes about 300 lines. A new file is for a new concept, not for each function, constant or error.
- **Names say what is inside** and are unique across the repo: `paymentLifecycle.ts`, `caseStatus.ts`, never `types.ts`, `constants.ts`, `utils.ts` or `helpers.ts`. Files are camelCase, React components PascalCase (`CaseTable.tsx`), directories lowercase kebab-case (`case-processor`). `index.ts` only re-exports.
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

The `type` tag names the variant (the interface name with a lowercase first letter). Tags come from **one `as const` object per concept**: the file that declares a group of related variants exports one object holding all their tags (`ProposalOutcomeType`), the same convention as statuses. A variant can belong to several unions (`ProposalInvalidated` answers approvals, rejections and dry runs), so the object belongs to the variants' file, not to one union. Code never retypes the string; lint rejects string literals as tags, `case` labels and `===` operands.

```typescript
export const PaymentEventType = { Settled: 'paymentSettled', Rejected: 'paymentRejected' } as const

/** The rail settled the payment. */
export interface PaymentSettled {
  readonly type: typeof PaymentEventType.Settled
  readonly paymentId: PaymentId
}

/** The rail rejected the payment. */
export interface PaymentRejected {
  readonly type: typeof PaymentEventType.Rejected
  readonly paymentId: PaymentId
  readonly reasonCode: ReasonCode
}

export type PaymentEvent = PaymentSettled | PaymentRejected

switch (event.type) {
  case PaymentEventType.Settled:
    return settle(event)
  case PaymentEventType.Rejected:
    return reject(event.reasonCode)
  default:
    return assertNever(event)
}
```

A file that declares a single union names the object after it. Unions of inline object types (reducer states and events in `app/`) follow the same pattern: `DemoBatchStateType = { Idle: 'idle', ... } as const`.

Older code still has one exported constant per variant (`export const ApprovalRecorded = 'approvalRecorded'`). It is valid and is being converted; write new unions with a tag object.

## TSDoc

- **Document an export when its name doesn't say it all:** what it guarantees, what it throws, units, why a value was chosen. Skip filler that restates the name (`/** The case with this id. */`).
- Business thresholds get a comment saying why the value was chosen.
- `@param` and `@returns` only when they add something; `@throws` for domain errors a caller should handle.
- Comments describe the code as it is: no "new", "improved" or history.

```typescript
/** Two approvals above this amount: a single reviewer can approve routine returns, not large ones. */
export const DUAL_APPROVAL_THRESHOLD_MINOR_UNITS = 500_000n
```
