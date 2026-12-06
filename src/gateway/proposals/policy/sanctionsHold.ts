import { CaseRoute } from '../../../../contract/cases/case.enums'
import { screenPayment, ScreeningResultType } from '../../../screening'

import type { EvidenceBundle } from '../../../../contract/cases/evidenceBundle.types'

/**
 * Whether a compliance case is a sanctions match: screening matches a party of the payment, or the gateway held the
 * case because a proposed resend matched.
 * @param evidence - the case evidence
 * @returns true for a sanctions match on the compliance route
 */
export function isSanctionsHold(evidence: EvidenceBundle): boolean {
  if (evidence.route !== CaseRoute.Compliance) return false
  if (evidence.sanctionsHold === true) return true

  const { debtor, creditor } = evidence.payment

  return screenPayment({ debtor, creditor }).type === ScreeningResultType.ScreeningMatch
}

/**
 * The evidence of a case held for compliance after a proposed resend matched sanctions screening: route `compliance`
 * and `sanctionsHold`, so policy treats it as a sanctions match and ops no longer sees it.
 * @param evidence - the case evidence
 * @returns the evidence to store with the route change
 */
export function heldForSanctions(evidence: EvidenceBundle): EvidenceBundle {
  return { ...evidence, route: CaseRoute.Compliance, sanctionsHold: true }
}
