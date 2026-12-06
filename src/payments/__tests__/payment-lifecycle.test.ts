import { describe, expect, it } from 'vitest'

import { PaymentStatus } from '../../../contract/payments/payment.types'
import { RailName } from '../../../contract/rails/rail-types'
import { InvalidPaymentTransitionError } from '../payment.errors'
import { PaymentTrigger, nextStatus } from '../payment-lifecycle'

describe('nextStatus', () => {
  describe('when the lifecycle allows the step', () => {
    it.each([
      [PaymentStatus.Created, PaymentTrigger.Submit, RailName.Sepa, PaymentStatus.Submitted],
      [PaymentStatus.Created, PaymentTrigger.Refuse, RailName.Sepa, PaymentStatus.Rejected],
      [PaymentStatus.Submitted, PaymentTrigger.Settle, RailName.Stablecoin, PaymentStatus.Settled],
      [PaymentStatus.Submitted, PaymentTrigger.Fail, RailName.Stablecoin, PaymentStatus.Failed],
      [PaymentStatus.Settled, PaymentTrigger.Return, RailName.Sepa, PaymentStatus.Returned],
      [PaymentStatus.Failed, PaymentTrigger.Resolve, RailName.Sepa, PaymentStatus.Resolved],
      [PaymentStatus.Returned, PaymentTrigger.Resolve, RailName.Sepa, PaymentStatus.Resolved],
    ])('%s + %s on %s gives %s', (from, trigger, rail, expected) => {
      expect(nextStatus(from, trigger, rail)).toBe(expected)
    })
  })

  describe('when the lifecycle does not allow the step', () => {
    it.each([
      [PaymentStatus.Submitted, PaymentTrigger.Submit, RailName.Sepa],
      [PaymentStatus.Created, PaymentTrigger.Settle, RailName.Sepa],
      [PaymentStatus.Settled, PaymentTrigger.Fail, RailName.Sepa],
      [PaymentStatus.Rejected, PaymentTrigger.Resolve, RailName.Sepa],
      [PaymentStatus.Settled, PaymentTrigger.Resolve, RailName.Sepa],
      [PaymentStatus.Submitted, PaymentTrigger.Return, RailName.Sepa],
      [PaymentStatus.Resolved, PaymentTrigger.Refuse, RailName.Sepa],
      [PaymentStatus.Settled, PaymentTrigger.Return, RailName.Stablecoin],
    ])('%s + %s on %s throws', (from, trigger, rail) => {
      expect(() => nextStatus(from, trigger, rail)).toThrow(InvalidPaymentTransitionError)
    })
  })
})
