import { FAILURE_EVENT_TYPES } from '../../payments'

import type { ReasonCode } from '../../../contract/rails/reason-codes'
import type { EvidenceBundle } from '../../../contract/cases/evidence-bundle.types'
import type { PaymentEvent } from '../../../contract/payments/payment.types'

interface Failure {
  readonly code: ReasonCode
  /** Evidence references: the failing event when it is found, else the payment. */
  readonly refs: readonly string[]
}

function compareNewestFirst(a: PaymentEvent, b: PaymentEvent): number {
  return Date.parse(b.occurredAt) - Date.parse(a.occurredAt) || a.id.localeCompare(b.id)
}

/**
 * The failure reason: `failureReasonCode` when the bundle has it, else the code of the latest failure event.
 * Events are ordered newest first, ties by id, so the result does not depend on the order of the array.
 */
export function findFailure(evidence: EvidenceBundle): Failure | undefined {
  const failures = evidence.events
    .filter((event) => FAILURE_EVENT_TYPES.includes(event.type) && event.reasonCode !== undefined)
    .sort(compareNewestFirst)

  const code = evidence.failureReasonCode ?? failures[0]?.reasonCode
  if (code === undefined) return undefined

  const event = failures.find((candidate) => candidate.reasonCode === code)

  return { code, refs: [event === undefined ? `payment:${evidence.payment.id}` : `event:${event.id}`] }
}
