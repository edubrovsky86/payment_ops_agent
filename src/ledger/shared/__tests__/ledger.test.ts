import { describe, expect, it } from 'vitest'

import { paymentIdSchema, proposalIdSchema, transactionIdSchema } from '../../../../contract/ids/entityIds.types'
import { LedgerKey } from '../ledger.types'

describe('LedgerKey', () => {
  it('builds the idempotency keys of src/ledger/README.md', () => {
    const paymentId = paymentIdSchema.parse('p1')

    expect([
      LedgerKey.hold(paymentId),
      LedgerKey.release(paymentId),
      LedgerKey.settle(paymentId),
      LedgerKey.fail(paymentId),
      LedgerKey.return(paymentId),
      LedgerKey.proposalPost(proposalIdSchema.parse('q1')),
      LedgerKey.reversal(transactionIdSchema.parse('t1')),
    ]).toStrictEqual([
      'payment:p1:hold',
      'payment:p1:release',
      'payment:p1:settle',
      'payment:p1:fail',
      'payment:p1:return',
      'proposal:q1:post',
      'reversal:t1',
    ])
  })
})
