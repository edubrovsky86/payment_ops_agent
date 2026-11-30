import { decideRoute } from '../rules'
import { CaseRoute } from '../types/caseRoute'
import { CaseStatus } from '../types/caseStatus'
import { PaymentEventType } from '../types/payment'

import type { CaseId } from '../types/entityIds'
import type { AccountDetails, EvidenceBundle } from '../types/evidenceBundle'
import type { Payment, PaymentEvent } from '../types/payment'

/** What the payments tables know about a failed payment. */
export interface CaseSource {
  readonly caseId: CaseId
  readonly payment: Payment
  /** Oldest first. */
  readonly events: readonly PaymentEvent[]
  readonly debtorAccount: AccountDetails
  readonly priorPayments: readonly Payment[]
}

/** A case ready to be inserted: its evidence bundle and the status it starts in. */
export interface CaseDraft {
  readonly evidence: EvidenceBundle
  readonly status: CaseStatus
}

const FAILURE_EVENT_TYPES: readonly PaymentEventType[] = [
  PaymentEventType.Failed,
  PaymentEventType.Rejected,
  PaymentEventType.Returned,
]

/**
 * Builds the evidence bundle of a new case and decides where it starts. Screening and the reason code run now:
 * a compliance case starts `escalated`, so rules and the agent never see it. Every other case starts `new`.
 * @param source - the payment, its events and the debited account
 * @param openedAt - when the case is opened
 */
export function draftCase(source: CaseSource, openedAt: Date): CaseDraft {
  const failureReasonCode = findFailureReasonCode(source.events)

  const unrouted: EvidenceBundle = {
    caseId: source.caseId,
    route: CaseRoute.Agent,
    payment: source.payment,
    ...(failureReasonCode === undefined ? {} : { failureReasonCode }),
    events: [...source.events],
    debtorAccount: source.debtorAccount,
    priorPayments: [...source.priorPayments],
    customerMessages: [],
    caseHistory: [],
  }

  const route = decideRoute(unrouted)

  const evidence: EvidenceBundle = {
    ...unrouted,
    route,
    caseHistory: [{ at: openedAt.toISOString(), description: describeOpening(route) }],
  }

  return { evidence, status: route === CaseRoute.Compliance ? CaseStatus.Escalated : CaseStatus.New }
}

/** The reason code of the latest failure, rejection or return event that has one. */
function findFailureReasonCode(events: readonly PaymentEvent[]): EvidenceBundle['failureReasonCode'] {
  return events.findLast((event) => FAILURE_EVENT_TYPES.includes(event.type) && event.reasonCode !== undefined)
    ?.reasonCode
}

/** The first line of a case history, and the reason of the audit entry written with it. */
export function describeOpening(route: CaseRoute): string {
  return `Case opened on route ${route}`
}
