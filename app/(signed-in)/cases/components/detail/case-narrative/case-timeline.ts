import { assertNever } from '../../../../../../contract/errors/assert-never'
import { PaymentEventType } from '../../../../../../contract/payments/payment.types'
import { reasonCodeText } from '../../../../../components/labels/case-labels'
import { RAIL_LABEL } from '../../../../../components/labels/ledger-labels'

import type { EvidenceBundle } from '../../../../../../contract/cases/evidence-bundle.types'

/*
 * The words of the case page around the decision: the sentence under the heading, the heading over the reasoning,
 * the timeline, and why a case without a fix to approve is with a person. Pure functions of the case.
 */

/** One line of the case's timeline. `key` is unique within the timeline. */
export interface TimelineEntry {
  readonly key: string
  readonly at: string
  readonly text: string
}

function eventText(type: PaymentEventType, rail: string): string {
  switch (type) {
    case PaymentEventType.Created:
      return 'Payment created'
    case PaymentEventType.Submitted:
      return `Sent to ${rail}`
    case PaymentEventType.Accepted:
      return `Accepted by ${rail}`
    case PaymentEventType.Settled:
      return 'Settled'
    case PaymentEventType.Rejected:
      return 'Refused before sending'
    case PaymentEventType.Failed:
      return 'Refused by the receiving side'
    case PaymentEventType.Returned:
      return "Returned by the beneficiary's bank"
    case PaymentEventType.Resolved:
      return 'Resolved'
    default:
      return assertNever(type)
  }
}

/**
 * The payment's events and then the case's history, as one timeline in the order they were recorded.
 * @param evidence - the case evidence
 * @returns one entry per event and history line
 */
export function caseTimeline(evidence: EvidenceBundle): readonly TimelineEntry[] {
  const rail = RAIL_LABEL[evidence.payment.rail]
  const events = evidence.events.map((event) => ({
    key: `event-${event.id}`,
    at: event.occurredAt,
    text: event.reasonCode
      ? `${eventText(event.type, rail)}: ${reasonCodeText(event.reasonCode)}`
      : eventText(event.type, rail),
  }))
  // History entries have no id; they are append-only, so their position identifies them.
  const history = evidence.caseHistory.map((entry, index) => ({
    key: `history-${index}`,
    at: entry.at,
    text: entry.description,
  }))

  // In the order recorded, not re-sorted by time: events of one moment share a timestamp, and the rail's order is the
  // true one. The case's history comes after the payment's events, as the case opens after the failure.
  return [...events, ...history]
}
