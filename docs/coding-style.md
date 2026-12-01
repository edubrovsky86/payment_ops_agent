# Coding style reference

Examples and full rules for code style. The short version is in the project coding rules; read this file before writing a new module or when unsure about a convention. Prettier and ESLint enforce most of it.

## File Organization Pattern

**For source files**:

```
src/
├── module.ts              # Source file
└── __tests__/
    └── module.test.ts     # Unit tests co-located
```

**Function ordering within files**:

- Functions MUST be ordered from most general to most specific (top-down reading)
- Public/exported functions MUST appear before private helper functions
- Main entry point functions MUST be at the top of the file
- Helper functions SHOULD follow in order of their usage

**Example**:

```typescript
// Good: Main function first, helpers follow
export async function mainFunction(): Promise<string> {
  const result = await helperFunction1()
  return helperFunction2(result)
}

async function helperFunction1(): Promise<string> {
  // Implementation
}

function helperFunction2(input: string): string {
  // Implementation
}

// Bad: Helpers before main function
async function helperFunction1(): Promise<string> {
  // Implementation
}

export async function mainFunction(): Promise<string> {
  const result = await helperFunction1()
  return helperFunction2(result)
}
```

**For integration tests**:

```
tests/integration/
└── feature.test.ts        # Tests public API
```

## TypeScript Type Safety

**Optional chaining for null safety**: Prefer optional chaining over verbose `typeof` checks when accessing potentially undefined properties:

```typescript
// Good: Optional chaining
return payment.counterparty?.address?.country

// Bad: Verbose checks
if (payment.counterparty && payment.counterparty.address) {
  return payment.counterparty.address.country
}
return undefined
```

**Strict requirements**:

```typescript
// Good: Explicit return types
export function process(input: string): string {
  return input.toUpperCase()
}

// Bad: No return type
export function process(input: string) {
  return input.toUpperCase()
}

// Good: Proper typing
export function getData(): { id: number; name: string } {
  return { id: 1, name: 'test' }
}

// Bad: Using any
export function getData(): any {
  return { id: 1, name: 'test' }
}
```

**Rules**:

- Always provide explicit return types in `src/**/*.ts` (React components and `app/` files may infer them)
- Never use `any` type (enforced by ESLint)
- Use TypeScript strict mode features
- Leverage type inference where appropriate

## Class Field Naming Conventions

**Private fields**: Use underscore prefix for private class fields to improve readability and distinguish them from public members.

```typescript
// Good: Private fields with underscore prefix
export class Example {
  private readonly _config: Config
  private _state: State

  constructor(config: Config) {
    this._config = config
    this._state = { initialized: false }
  }

  public getConfig(): Config {
    return this._config
  }
}

// Bad: No underscore for private fields
export class Example {
  private readonly config: Config // Missing underscore

  constructor(config: Config) {
    this.config = config
  }
}
```

**Rules**:

- Private fields MUST use underscore prefix (e.g., `_field`)
- Public fields MUST NOT use underscore prefix
- This convention improves code readability and makes the distinction between public and private members immediately visible

## Documentation Requirements

**TSDoc format** (required for all exported functions):

````typescript
/**
 * Brief description of what the function does.
 *
 * @param paramName - Description of the parameter
 * @param optionalParam - Description of optional parameter
 * @returns Description of what is returned
 */
export function functionName(paramName: string, optionalParam?: number): string {
  // Implementation
}
````

**Interface property documentation**:

```typescript
/**
 * Interface description.
 */
export interface MyConfig {
  /**
   * Single-line description of the property.
   */
  propertyName: string

  /**
   * Single-line description with optional reference link.
   * @see https://docs.example.com/property-details
   */
  anotherProperty?: number
}
```

**Requirements**:

- All exported functions, classes, and interfaces must have TSDoc
- Include `@param` for all parameters
- Include `@returns` for return values
- Include `@example` only for exported classes
- Do NOT include `@example` for type definitions, interfaces, or internal types
- Interface properties MUST have single-line descriptions
- Interface properties MAY include an optional `@see` link for additional details
- TSDoc syntax is validated by ESLint (`tsdoc/syntax`). Presence of TSDoc is checked in review

## Code Style Guidelines

**Formatting** (enforced by Prettier):

- No semicolons
- Single quotes
- Line length: 120 characters
- Tab width: 2 spaces
- Trailing commas in ES5 style

**Example**:

```typescript
export function example(name: string, options?: Options): Result {
  const config = {
    name,
    enabled: true,
    settings: {
      timeout: 5000,
      retries: 3,
    },
  }

  return processConfig(config)
}
```

## Import Organization

Use relative imports for internal modules. Organize imports in this order:

```typescript
// 1. External dependencies
import { something } from 'external-package'

// 2. Internal modules (using relative paths)
import { LedgerService } from '../ledger'
import { PaymentService } from '../payments'

// 3. Types (if separate)
import type { Options, Config } from '../types'
```

## Interface and Type Organization

**When defining interfaces or types, organize them so the top-level interface comes first, followed by its dependencies, and then all nested dependencies.**

```typescript
// Correct - Top-level first, then dependencies
export interface LedgerTransaction {
  readonly id: TransactionId
  readonly idempotencyKey: string
  readonly entries: readonly LedgerEntry[]
}

export interface LedgerEntry {
  readonly accountId: AccountId
  readonly amount: MinorUnits
  readonly currency: Currency
}

export type MinorUnits = bigint & { readonly __brand: 'MinorUnits' }

export const Currency = { Eur: 'EUR', Usdc: 'USDC' } as const
export type Currency = (typeof Currency)[keyof typeof Currency]

// Wrong - Dependencies before top-level
export type Currency = 'EUR' | 'USDC'

export interface LedgerTransaction {
  // Top-level should come first
  id: string
  entries: LedgerEntry[]
}
```

**Rationale**: This ordering makes files more readable by providing an overview first, then details.

## Discriminated Union Naming Convention

**When creating discriminated unions with a `type` field, the type value MUST match the interface name with the first letter lowercase, and a constant with the interface's name holds it.** Code builds, switches on and compares tags through that constant, never by retyping the string. Lint rejects a string literal as a `type` value, a `case` label or a `===` operand.

```typescript
// Correct - one constant per variant, named like its interface
export const PaymentSettled = 'paymentSettled'
/** The rail settled the payment. */
export interface PaymentSettled {
  readonly type: typeof PaymentSettled
  readonly paymentId: PaymentId
}

export const PaymentRejected = 'paymentRejected'
/** The rail rejected the payment. */
export interface PaymentRejected {
  readonly type: typeof PaymentRejected
  readonly paymentId: PaymentId
  readonly reasonCode: ReasonCode
}

export type PaymentEvent = PaymentSettled | PaymentRejected

// Using it: the constant is a value, so import it without `type`
import { PaymentRejected, PaymentSettled } from './paymentEvent'

const event: PaymentEvent = { type: PaymentSettled, paymentId }

switch (event.type) {
  case PaymentSettled:
    return settle(event)
  case PaymentRejected:
    return reject(event.reasonCode)
  default:
    return assertNever(event)
}

// Wrong - the tag retyped as a string, and a tag that doesn't match the interface name
case 'paymentSettled':
export interface PaymentRejected {
  readonly type: 'rejected' // Should be typeof PaymentRejected, holding 'paymentRejected'
}
```

A union of inline object types (reducer states and events in `app/`) has no interface names to reuse. It gets one `as const` object named after the union plus `Type`:

```typescript
export const DemoBatchStateType = { Idle: 'idle', Loading: 'loading', Failed: 'failed' } as const

export type DemoBatchState =
  | { readonly type: typeof DemoBatchStateType.Idle }
  | { readonly type: typeof DemoBatchStateType.Loading }
  | { readonly type: typeof DemoBatchStateType.Failed; readonly message: string }
```

**Rationale**: The tag string is written once. A typo fails to compile, `switch` still narrows the union, and the `never` check still catches a missing variant. The constant shares its interface's name, so there is no second naming scheme to learn.


## Error Handling

```typescript
// Good: domain error class from src/errors/
import { ValidationError } from '../errors'

export function process(input: string): string {
  if (!input) {
    throw new ValidationError('Input cannot be empty')
  }
  return input.trim()
}

// Bad: generic Error for a domain failure
throw new Error('Input cannot be empty')
```

## Test Assertions

When asserting on objects, prefer `toStrictEqual` for full object comparison rather than checking individual fields:

```typescript
// Good: Full object assertion with toStrictEqual
expect(await ledger.getEntries(txId)).toStrictEqual([
  { accountId: 'customer-1', amount: -10000n, currency: 'EUR' },
  { accountId: 'holds', amount: 10000n, currency: 'EUR' },
])

// Bad: Checking individual fields
const entries = await ledger.getEntries(txId)
expect(entries[0].amount).toBe(-10000n)
expect(entries[1].accountId).toBe('holds')
```

**Rationale**: Full object assertions catch unexpected properties and ensure the complete shape is correct.


## File organization

The project coding rules say: unique descriptive camelCase file names (never `types.ts`, `constants.ts`, `errors.ts`, `utils.ts`), no grab-bag files, constants, interfaces and types declared at the top of the file that uses them, and moved to a named file when an interface is shared by several implementations or when other directories need it, a Zod schema and its inferred type in one file, `index.ts` for re-exports only.
