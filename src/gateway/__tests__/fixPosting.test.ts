import { describe, expect, it } from 'vitest'

import { evidenceFixture } from './evidenceFixture'
import { planFixPosting } from '../fixPosting'
import { FixAction } from '../../../contract/cases/caseEnums'
import { LedgerReason } from '../../../contract/ledger/ledgerEnums'
import { toMinorUnits } from '../../../contract/money/minorUnits'
import { RailName } from '../../../contract/rails/railTypes'
import { accountIdSchema } from '../../../contract/ids/entityIds'

const RAIL_ACCOUNTS = { suspense: accountIdSchema.parse('suspense_sepa'), holds: accountIdSchema.parse('holds_sepa') }
const AMOUNT = toMinorUnits(10_000n)
const NEGATIVE_AMOUNT = toMinorUnits(-10_000n)

describe('planFixPosting', () => {
  describe('when the fix is return_to_sender', () => {
    it('moves the amount from suspense to the customer account', () => {
      expect(planFixPosting(FixAction.ReturnToSender, evidenceFixture(), RAIL_ACCOUNTS)).toStrictEqual({
        reason: LedgerReason.FixReturnToSender,
        entries: [
          { accountId: 'suspense_sepa', amount: NEGATIVE_AMOUNT, currency: 'EUR' },
          { accountId: 'customer-eur', amount: AMOUNT, currency: 'EUR' },
        ],
      })
    })
  })

  describe('when the fix is resend_corrected', () => {
    it('moves the amount from suspense to holds in the payment currency', () => {
      const evidence = evidenceFixture({ rail: RailName.Stablecoin })
      const rail = { suspense: accountIdSchema.parse('suspense_stable'), holds: accountIdSchema.parse('holds_stable') }

      expect(planFixPosting(FixAction.ResendCorrected, evidence, rail)).toStrictEqual({
        reason: LedgerReason.FixResendCorrected,
        entries: [
          { accountId: 'suspense_stable', amount: NEGATIVE_AMOUNT, currency: 'USDC' },
          { accountId: 'holds_stable', amount: AMOUNT, currency: 'USDC' },
        ],
      })
    })
  })

  describe('when the fix moves no money', () => {
    it.each([FixAction.RequestInfo, FixAction.Escalate])('returns nothing for %s', (action) => {
      expect(planFixPosting(action, evidenceFixture(), RAIL_ACCOUNTS)).toBeUndefined()
    })
  })
})
