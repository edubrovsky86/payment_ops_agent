import type { FixAction } from '../../../../contract/cases/case-enums.consts'

import type { EvidenceBundle } from '../../../../contract/cases/evidence-bundle.types'
import type { Proposal } from '../../../../contract/gateway/proposal.types'
import type { Party } from '../../../../contract/rails/rail-types'

export type ResendProposal = Extract<Proposal, { action: typeof FixAction.ResendCorrected }>

/**
 * The beneficiary a resend would pay: the original creditor with the proposal's corrections applied.
 * @param proposal - the resend, with real values
 * @param evidence - the case evidence
 * @returns the resulting creditor
 */
export function resendCreditor(proposal: ResendProposal, evidence: EvidenceBundle): Party {
  const { creditor } = evidence.payment
  const network = proposal.params.network ?? creditor.network

  return {
    name: proposal.params.creditorName ?? creditor.name,
    account: proposal.params.creditorAccount ?? creditor.account,
    ...(network === undefined ? {} : { network }),
  }
}
