import { describe, expect, it } from 'vitest'

import {
  reversalApprovalFixture,
  reversalRequestFixture,
} from '../../../../../../contract/api/__tests__/reversalRequestFixture'
import { ReversalRequestStatus } from '../../../../../../contract/ledger/ledgerEnums.consts'
import { transactionIdSchema } from '../../../../../../contract/ids/entityIds.types'
import { IDLE_REVERSAL_CALL, ReversalCallStateType, reversalOutcomeText, reversalStatusText } from '../reversalCall'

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

describe('reversalStatusText', () => {
  it('says the change is on its way, then what the gateway did, and nothing before', () => {
    const done = { type: ReversalCallStateType.Done, request: reversalRequestFixture() } as const

    expect([
      reversalStatusText(true, done, 'Sending…'),
      reversalStatusText(false, done, 'Sending…'),
      reversalStatusText(false, IDLE_REVERSAL_CALL, 'Sending…'),
      reversalStatusText(false, { type: ReversalCallStateType.Failed, message: 'refused' }, 'Sending…'),
    ]).toStrictEqual(['Sending…', 'Reversal requested. It needs 2 approvals from other reviewers.', '', ''])
  })
})
