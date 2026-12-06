import { describe, expect, it } from 'vitest'

import { PaymentStatus } from '../../../../contract/payments/payment.types'
import { RailName } from '../../../../contract/rails/railTypes'
import { accountIdSchema, paymentIdSchema } from '../../../../contract/ids/entityIds.types'
import { Currency } from '../../../../contract/money/currency'
import { toMinorUnits } from '../../../../contract/money/minorUnits'
import { isSameRequest } from '../paymentRequest'

import type { CreatePaymentRequest, PaymentRecord } from '../../paymentRecord.types'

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

  // One case per instruction field: a replay that differs in any of them must not return the stored payment.
  it.each([
    ['rail', { rail: RailName.Stablecoin }],
    ['debit account', { debitAccountId: accountIdSchema.parse('other_eur') }],
    ['amount', { amount: toMinorUnits(1_001n) }],
    ['currency', { currency: Currency.Usdc }],
    ['remittance text', { remittanceText: 'Other' }],
    ['resent payment', { resendsPaymentId: paymentIdSchema.parse('p0') }],
    ['debtor name', { debtor: { name: 'Other', account: 'DE1' } }],
    ['debtor account', { debtor: { name: 'Acme', account: 'DE9' } }],
    ['debtor network', { debtor: { name: 'Acme', account: 'DE1', network: 'ethereum' } }],
    ['creditor name', { creditor: { name: 'Other', account: 'DE2' } }],
    ['creditor account', { creditor: { name: 'Bob', account: 'DE3' } }],
    ['creditor network', { creditor: { name: 'Bob', account: 'DE2', network: 'ethereum' } }],
  ])('rejects a different %s', (_label, change) => {
    expect(isSameRequest(stored, { ...request, ...change })).toBe(false)
  })
})
