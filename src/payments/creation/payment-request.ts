import { ValidationError } from '../../../contract/errors/app.errors'
import { AccountKind } from '../../../contract/ledger/ledger-enums.consts'
import { RailName } from '../../../contract/rails/rail-types'
import { Currency } from '../../../contract/money/currency'

import type { LedgerAccount } from '../../ledger'
import type { Party } from '../../../contract/rails/rail-types'
import type { CreatePaymentRequest, PaymentRecord } from '../payment-record.types'

/** The currency each rail moves. There is no foreign exchange, so a payment's currency is its rail's. */
export const RAIL_CURRENCY: Readonly<Record<RailName, Currency>> = {
  [RailName.Sepa]: Currency.Eur,
  [RailName.Stablecoin]: Currency.Usdc,
}

/** The largest amount a Postgres `bigint` column holds. */
const MAX_AMOUNT_MINOR_UNITS = 2n ** 63n - 1n

/**
 * Checks a create request before anything is written: the amount is above zero and fits a `bigint` column, the currency is the rail's, and
 * the paying account is a customer account in that currency.
 * @param request - the payment instruction
 * @param debitAccount - the account named by `request.debitAccountId`
 * @throws ValidationError when a rule is broken
 */
export function assertPayableRequest(request: CreatePaymentRequest, debitAccount: LedgerAccount): void {
  if (request.amount <= 0n) throw new ValidationError('A payment amount must be above zero')

  if (request.amount > MAX_AMOUNT_MINOR_UNITS) throw new ValidationError('A payment amount is too large')

  if (request.currency !== RAIL_CURRENCY[request.rail]) {
    throw new ValidationError(`${request.rail} payments are in ${RAIL_CURRENCY[request.rail]}`)
  }

  if (debitAccount.kind !== AccountKind.Customer || debitAccount.currency !== request.currency) {
    throw new ValidationError('The paying account must be a customer account in the payment currency')
  }
}

function isSameParty(a: Party, b: Party): boolean {
  return a.name === b.name && a.account === b.account && a.network === b.network
}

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
