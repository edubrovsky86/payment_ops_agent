import type { CaseRecord } from '../../cases/caseRecord'
import type { CaseSummary } from '../../../contract/api/caseListApi'
import type { PaymentId } from '../../../contract/ids/entityIds'

const REFERENCE_PREFIX = 'PAY-'
const REFERENCE_LENGTH = 8

/** The short name of a payment shown in lists: the start of its id. */
export function paymentReference(paymentId: PaymentId): string {
  return `${REFERENCE_PREFIX}${paymentId.slice(0, REFERENCE_LENGTH).toUpperCase()}`
}

/** The queue row of a case. */
export function toCaseSummary(record: CaseRecord): CaseSummary {
  const { payment, failureReasonCode } = record.evidence

  return {
    id: record.id,
    paymentId: record.paymentId,
    reference: paymentReference(record.paymentId),
    rail: payment.rail,
    amount: payment.amount,
    currency: payment.currency,
    reasonCode: failureReasonCode ?? null,
    route: record.route,
    status: record.status,
    createdAt: record.createdAt.toISOString(),
  }
}
