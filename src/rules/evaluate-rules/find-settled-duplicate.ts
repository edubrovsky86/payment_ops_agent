import { PaymentStatus } from '../../../contract/payments/payment.types'

import type { EvidenceBundle } from '../../../contract/cases/evidence-bundle.types'
import type { Payment } from '../../../contract/payments/payment.types'

/** A retry by the customer usually comes the same day or the next, so two days covers it without hiding real repeat payments. */
export const DUPLICATE_WINDOW_DAYS = 2

export const MS_PER_DAY = 86_400_000

function isWithinWindow(payment: Payment, prior: Payment, windowMs: number): boolean {
  const elapsedMs = Date.parse(payment.createdAt) - Date.parse(prior.settledAt ?? prior.createdAt)
  return elapsedMs >= 0 && elapsedMs <= windowMs
}

/** Network and rail are not compared: DUPL is a SEPA code, so duplicates are SEPA payments. */
function sameDetails(a: Payment, b: Payment): boolean {
  return (
    a.amount === b.amount &&
    a.currency === b.currency &&
    a.remittanceText === b.remittanceText &&
    a.debtor.name === b.debtor.name &&
    a.debtor.account === b.debtor.account &&
    a.creditor.name === b.creditor.name &&
    a.creditor.account === b.creditor.account
  )
}

/**
 * An earlier payment with the same parties, amount, currency and remittance text that settled inside the window,
 * measured from its `settledAt` (its `createdAt` when absent) to the creation of this payment.
 */
export function findSettledDuplicate(evidence: EvidenceBundle): Payment | undefined {
  const { payment } = evidence
  const windowMs = DUPLICATE_WINDOW_DAYS * MS_PER_DAY

  return evidence.priorPayments.find(
    (prior) =>
      prior.id !== payment.id &&
      prior.status === PaymentStatus.Settled &&
      isWithinWindow(payment, prior, windowMs) &&
      sameDetails(payment, prior),
  )
}
