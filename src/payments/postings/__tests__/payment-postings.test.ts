import { describe, expect, it } from 'vitest'

import { LedgerReason } from '../../../../contract/ledger/ledger-enums.consts'
import { paymentIdSchema } from '../../../../contract/ids/entity-ids.types'
import { AccountRole } from '../../../ledger/account-role.consts'
import { POSTING_PLANS, PostingStep } from '../payment-postings'

describe('POSTING_PLANS', () => {
  it('follows the postings table of src/ledger/README.md', () => {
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
