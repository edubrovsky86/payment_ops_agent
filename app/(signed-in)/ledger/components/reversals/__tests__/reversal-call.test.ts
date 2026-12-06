import { describe, expect, it } from 'vitest'

import {
  reversalApprovalFixture,
  reversalRequestFixture,
} from '../../../../../../contract/api/__tests__/reversal-request-fixture'
import { ReversalRequestStatus } from '../../../../../../contract/ledger/ledger-enums.consts'
import { transactionIdSchema } from '../../../../../../contract/ids/entity-ids.types'
import { reversalOutcomeText } from '../reversal-call'

describe('reversalOutcomeText', () => {
  it('says what the gateway did with the request', () => {
    expect([
      reversalOutcomeText(reversalRequestFixture()),
      reversalOutcomeText(reversalRequestFixture({ decisions: [reversalApprovalFixture('Ben')] })),
      reversalOutcomeText(
        reversalRequestFixture({
          status: ReversalRequestStatus.Posted,
          reversalId: transactionIdSchema.parse('txn-reversal-1'),
        }),
      ),
      reversalOutcomeText(reversalRequestFixture({ status: ReversalRequestStatus.Posted })),
      reversalOutcomeText(reversalRequestFixture({ status: ReversalRequestStatus.Rejected })),
    ]).toStrictEqual([
      'Reversal requested. It needs 2 approvals from other reviewers.',
      'Approval recorded: 1 of 2.',
      'Reversal posted as txn-reversal-1.',
      'Reversal posted as a new transaction.',
      'Reversal request closed. Nothing was posted.',
    ])
  })
})
