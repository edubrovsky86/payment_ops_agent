import type { Party, RailName } from '../../contract/rails/rail-types'
import type { Payment } from '../../contract/payments/payment.types'
import type { AccountId, PaymentId } from '../../contract/ids/entity-ids.types'
import type { Currency } from '../../contract/money/currency'
import type { MinorUnits } from '../../contract/money/minor-units'

/** A request to create a payment. The `idempotencyKey` makes a retried request return the original payment. */
export interface CreatePaymentRequest {
  readonly idempotencyKey: string
  readonly rail: RailName
  /** The customer ledger account that pays. */
  readonly debitAccountId: AccountId
  readonly amount: MinorUnits
  readonly currency: Currency
  readonly debtor: Party
  readonly creditor: Party
  readonly remittanceText: string
  /** Set when the payment is a `resend_corrected` fix of an earlier payment. */
  readonly resendsPaymentId?: PaymentId
}

/** A stored payment: the public `Payment` plus what the payment service needs. */
export interface PaymentRecord extends Payment {
  readonly idempotencyKey: string
  readonly debitAccountId: AccountId
  /** When the case of a failed or returned payment was opened. Absent until then. */
  readonly caseOpenedAt?: string
}
