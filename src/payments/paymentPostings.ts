import { LedgerKey } from '../ledger/ledgerKey'
import { LedgerReason } from '../../contract/ledger/ledgerReason'
import { toMinorUnits } from '../../contract/money/minorUnits'
import { AccountRole } from './accountRole'

import type { LedgerEntry } from '../ledger/ledgerTypes'
import type { AccountId, PaymentId } from '../../contract/ids/entityIds'
import type { Money } from '../../contract/money/money'

/** The postings of a payment's lifecycle (docs/domain.md, Postings). */
export const PostingStep = {
  Hold: 'hold',
  Release: 'release',
  Settle: 'settle',
  Fail: 'fail',
  Return: 'return',
} as const
export type PostingStep = (typeof PostingStep)[keyof typeof PostingStep]

/** Where a step moves the money, why, and the idempotency key that makes it post once. */
export interface PostingPlan {
  readonly from: AccountRole
  readonly to: AccountRole
  readonly reason: LedgerReason
  readonly key: (paymentId: PaymentId) => string
}

/** One plan per step, as in the Postings table of docs/domain.md. */
export const POSTING_PLANS = {
  [PostingStep.Hold]: {
    from: AccountRole.Customer,
    to: AccountRole.Holds,
    reason: LedgerReason.PaymentHold,
    key: LedgerKey.hold,
  },
  [PostingStep.Release]: {
    from: AccountRole.Holds,
    to: AccountRole.Customer,
    reason: LedgerReason.PaymentRelease,
    key: LedgerKey.release,
  },
  [PostingStep.Settle]: {
    from: AccountRole.Holds,
    to: AccountRole.RailSettlement,
    reason: LedgerReason.PaymentSettle,
    key: LedgerKey.settle,
  },
  [PostingStep.Fail]: {
    from: AccountRole.Holds,
    to: AccountRole.Suspense,
    reason: LedgerReason.PaymentFail,
    key: LedgerKey.fail,
  },
  [PostingStep.Return]: {
    from: AccountRole.RailSettlement,
    to: AccountRole.Suspense,
    reason: LedgerReason.PaymentReturn,
    key: LedgerKey.return,
  },
} as const satisfies Record<PostingStep, PostingPlan>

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
