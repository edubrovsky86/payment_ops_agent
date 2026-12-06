import { formatMoney } from '../../../../../../contract/money/money'
import { PaymentEventType } from '../../../../../../contract/payments/payment.types'
import { reasonCodeText } from '../../../../../components/labels/case-labels'
import { formatAge, formatTimestamp } from '../../../../../components/labels/format-time'
import { RAIL_LABEL } from '../../../../../components/labels/ledger-labels'

import type { CaseSummary } from '../../../../../../contract/api/case-list-api.types'
import type { EvidenceBundle } from '../../../../../../contract/cases/evidence-bundle.types'

/** The payment events that mean the payment failed, in the words of the sentence under the heading. */
const FAILURE_VERB: Partial<Record<PaymentEventType, string>> = {
  [PaymentEventType.Failed]: 'failed',
  [PaymentEventType.Rejected]: 'was refused',
  [PaymentEventType.Returned]: 'was returned',
}

/**
 * The sentence under the case heading: what happened to the payment, how long ago and when, and why.
 * @param summary - the case summary
 * @param evidence - the case evidence, for the failure event
 * @param now - the current time, passed in so the sentence stays pure
 * @returns for example `SEPA payment of 18,500.00 EUR failed 20h ago (2026-12-01 20:14 UTC). Account closed (AC04).`
 */
export function caseLede(summary: CaseSummary, evidence: EvidenceBundle, now: Date): string {
  const failure = evidence.events.findLast((event) => FAILURE_VERB[event.type] !== undefined)
  const money = formatMoney({ amount: summary.amount, currency: summary.currency })
  const what = failure
    ? `${RAIL_LABEL[summary.rail]} payment of ${money} ${FAILURE_VERB[failure.type] ?? 'failed'} ${formatAge(failure.occurredAt, now)} ago (${formatTimestamp(failure.occurredAt)}).`
    : `${RAIL_LABEL[summary.rail]} payment of ${money}.`
  const code = evidence.failureReasonCode ?? summary.reasonCode

  return code ? `${what} ${reasonCodeText(code)}.` : what
}
