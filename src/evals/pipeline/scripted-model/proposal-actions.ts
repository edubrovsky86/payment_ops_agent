import { Confidence } from '../../../../contract/gateway/proposal.types'
import { FixAction } from '../../../../contract/cases/case-enums.consts'

import type { Proposal } from '../../../../contract/gateway/proposal.types'

export function requestInfo(message: string): Proposal {
  return {
    action: FixAction.RequestInfo,
    params: { message },
    confidence: Confidence.Medium,
    reasoning: message,
    evidenceRefs: [],
  }
}

export function resend(
  params: Extract<Proposal, { action: typeof FixAction.ResendCorrected }>['params'],
  reasoning: string,
): Proposal {
  return {
    action: FixAction.ResendCorrected,
    params,
    confidence: Confidence.Medium,
    reasoning,
    evidenceRefs: ['customerMessages[0]'],
  }
}
