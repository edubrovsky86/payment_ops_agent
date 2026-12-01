import type { Party } from '../../contract/rails/railTypes'
import type { CreatePaymentRequest, PaymentRecord } from './paymentRecord'

/**
 * Tells whether a stored payment is the one a repeated create request asks for.
 * @param existing - the payment stored under the idempotency key
 * @param request - the repeated request
 * @returns true when every instruction field is equal
 */
export function isSameRequest(existing: PaymentRecord, request: CreatePaymentRequest): boolean {
  return (
    existing.rail === request.rail &&
    existing.debitAccountId === request.debitAccountId &&
    existing.amount === request.amount &&
    existing.currency === request.currency &&
    existing.remittanceText === request.remittanceText &&
    existing.resendsPaymentId === request.resendsPaymentId &&
    isSameParty(existing.debtor, request.debtor) &&
    isSameParty(existing.creditor, request.creditor)
  )
}

function isSameParty(a: Party, b: Party): boolean {
  return a.name === b.name && a.account === b.account && a.network === b.network
}
