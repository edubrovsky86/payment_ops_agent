import { BlockCode } from '../../../../contract/gateway/policy-decision.types'
import { FixAction } from '../../../../contract/cases/case-enums.consts'
import { screenPayment, ScreeningResultType } from '../../../screening'
import { blocked } from './blocked'
import { resendCreditor } from './resend-creditor'

import type { PolicyBlocked } from '../../../../contract/gateway/policy-decision.types'
import type { EvidenceBundle } from '../../../../contract/cases/evidence-bundle.types'
import type { Proposal } from '../../../../contract/gateway/proposal.types'

/** A resend is a new outgoing payment, so its parties are screened like one: an edit cannot pay a listed name. */
export function checkResendScreening(proposal: Proposal, evidence: EvidenceBundle): PolicyBlocked | undefined {
  if (proposal.action !== FixAction.ResendCorrected) return undefined

  const screening = screenPayment({ debtor: evidence.payment.debtor, creditor: resendCreditor(proposal, evidence) })

  if (screening.type === ScreeningResultType.ScreeningClear) return undefined

  // No list entry or score: the reason reaches the reviewer who proposed it, who may not be compliance.
  return blocked(
    BlockCode.SanctionsMatch,
    `Sanctions screening matched the resend's ${screening.party}: the case is held for compliance`,
  )
}
