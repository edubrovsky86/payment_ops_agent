import { ValidationError } from '../errors'
import { AccountKind } from '../../contract/ledger/ledgerEnums'
import { RAIL_CURRENCY } from './railCurrency'

import type { LedgerAccount } from '../ledger/ledgerTypes'
import type { CreatePaymentRequest } from './paymentRecord'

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
