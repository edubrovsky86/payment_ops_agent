import { describe, expect, it } from 'vitest'

import { LedgerReason } from '../../../contract/ledger/ledgerReason'
import { accountIdSchema, paymentIdSchema } from '../../../contract/ids/entityIds'
import { Currency } from '../../../contract/money/currency'
import { toMinorUnits } from '../../../contract/money/minorUnits'
import { AccountRole } from '../accountRole'
import { POSTING_PLANS, PostingStep, transferEntries } from '../paymentPostings'

describe('transferEntries', () => {
  it('moves the amount out of the first account and into the second', () => {
    const from = accountIdSchema.parse('a')
    const to = accountIdSchema.parse('b')

    expect(transferEntries({ from, to }, { amount: toMinorUnits(250n), currency: Currency.Usdc })).toStrictEqual([
      { accountId: from, amount: -250n, currency: Currency.Usdc },
      { accountId: to, amount: 250n, currency: Currency.Usdc },
    ])
  })
})

describe('POSTING_PLANS', () => {
  it('follows the postings table of docs/domain.md', () => {
    const id = paymentIdSchema.parse('p1')

    const summary = Object.entries(POSTING_PLANS).map(([step, plan]) => [
      step,
      plan.from,
      plan.to,
      plan.reason,
      plan.key(id),
    ])

    expect(summary).toStrictEqual([
      [PostingStep.Hold, AccountRole.Customer, AccountRole.Holds, LedgerReason.PaymentHold, 'payment:p1:hold'],
      [PostingStep.Release, AccountRole.Holds, AccountRole.Customer, LedgerReason.PaymentRelease, 'payment:p1:release'],
      [
        PostingStep.Settle,
        AccountRole.Holds,
        AccountRole.RailSettlement,
        LedgerReason.PaymentSettle,
        'payment:p1:settle',
      ],
      [PostingStep.Fail, AccountRole.Holds, AccountRole.Suspense, LedgerReason.PaymentFail, 'payment:p1:fail'],
      [
        PostingStep.Return,
        AccountRole.RailSettlement,
        AccountRole.Suspense,
        LedgerReason.PaymentReturn,
        'payment:p1:return',
      ],
    ])
  })
})
