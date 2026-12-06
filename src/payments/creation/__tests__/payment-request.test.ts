import { describe, expect, it } from 'vitest'

import { PaymentStatus } from '../../../../contract/payments/payment.types'
import { RailName } from '../../../../contract/rails/rail-types'
import { accountIdSchema, paymentIdSchema } from '../../../../contract/ids/entity-ids.types'
import { Currency } from '../../../../contract/money/currency'
import { toMinorUnits } from '../../../../contract/money/minor-units'
import { isSameRequest } from '../payment-request'

import type { CreatePaymentRequest, PaymentRecord } from '../../payment-record.types'

const request: CreatePaymentRequest = {
  idempotencyKey: 'k1',
  rail: RailName.Sepa,
  debitAccountId: accountIdSchema.parse('acme_gmbh_eur'),
  amount: toMinorUnits(1_000n),
  currency: Currency.Eur,
  debtor: { name: 'Acme', account: 'DE1' },
  creditor: { name: 'Bob', account: 'DE2' },
  remittanceText: 'Invoice',
}
const stored: PaymentRecord = {
  ...request,
  id: paymentIdSchema.parse('p1'),
  status: PaymentStatus.Submitted,
  createdAt: new Date(0).toISOString(),
}

describe('isSameRequest', () => {
  it('accepts the request the payment was created from', () => {
    expect(isSameRequest(stored, request)).toBe(true)
  })

  it.each([
    ['amount', { amount: toMinorUnits(1_001n) }],
    ['creditor', { creditor: { name: 'Bob', account: 'DE3' } }],
    ['resent payment', { resendsPaymentId: paymentIdSchema.parse('p0') }],
    ['remittance text', { remittanceText: 'Other' }],
  ])('rejects a different %s', (_label, change) => {
    expect(isSameRequest(stored, { ...request, ...change })).toBe(false)
  })
})
