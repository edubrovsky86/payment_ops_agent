import { ValidationError } from '../../../contract/errors/app.errors'
import { toMinorUnits } from '../../../contract/money/minorUnits'

import type { AccountId } from '../../../contract/ids/entityIds.types'
import type { Money } from '../../../contract/money/money'
import type { LedgerAccount, LedgerEntry, LedgerTransaction, PostTransactionRequest } from '../shared/ledger.types'

const MIN_ENTRIES = 2

/**
 * Checks the double-entry rules before anything is written: at least two entries, one currency equal to
 * every account's currency, and a sum of zero. The database enforces the same rules at commit.
 * @param entries - the entries of one transaction
 * @param accounts - the accounts the entries refer to
 * @throws ValidationError when a rule is broken
 */
export function assertValidEntries(
  entries: readonly LedgerEntry[],
  accounts: ReadonlyMap<AccountId, LedgerAccount>,
): void {
  if (entries.length < MIN_ENTRIES) throw new ValidationError('A transaction needs at least two entries')

  if (new Set(entries.map((entry) => entry.currency)).size > 1)
    throw new ValidationError('A transaction has one currency')

  for (const entry of entries) {
    if (accounts.get(entry.accountId)?.currency !== entry.currency) {
      throw new ValidationError('An entry must be in its account currency')
    }
  }

  if (entries.reduce((total, entry) => total + entry.amount, 0n) !== 0n) {
    throw new ValidationError('Entries must sum to zero')
  }
}

/**
 * Builds the opposite entries of a transaction, in the same order.
 * @param entries - the entries to undo
 * @returns the entries with every amount negated
 */
export function negateEntries(entries: readonly LedgerEntry[]): LedgerEntry[] {
  return entries.map((entry) => ({
    accountId: entry.accountId,
    amount: toMinorUnits(0n - entry.amount),
    currency: entry.currency,
  }))
}

function entryKeys(entries: readonly LedgerEntry[]): string {
  return entries
    .map((entry) => `${entry.accountId}|${entry.currency}|${entry.amount}`)
    .sort()
    .join(',')
}

/**
 * Tells whether a stored transaction is the one a repeated request asks for.
 * @param existing - the transaction stored under the idempotency key
 * @param request - the repeated request
 * @returns true when reason, reference and entries (in any order) are equal
 */
export function isSameRequest(existing: LedgerTransaction, request: PostTransactionRequest): boolean {
  return (
    existing.reason === request.reason &&
    existing.reference.paymentId === request.reference?.paymentId &&
    existing.reference.caseId === request.reference?.caseId &&
    entryKeys(existing.entries) === entryKeys(request.entries)
  )
}

/**
 * Builds the two entries of a transfer: the amount leaves `from` and enters `to`.
 * @param accounts - the account the money leaves and the account it enters
 * @param money - the amount, in the currency of both accounts
 * @returns a negative entry on `from` and a positive entry on `to`
 */
export function transferEntries(
  accounts: { readonly from: AccountId; readonly to: AccountId },
  money: Money,
): LedgerEntry[] {
  return [
    { accountId: accounts.from, amount: toMinorUnits(0n - money.amount), currency: money.currency },
    { accountId: accounts.to, amount: money.amount, currency: money.currency },
  ]
}
