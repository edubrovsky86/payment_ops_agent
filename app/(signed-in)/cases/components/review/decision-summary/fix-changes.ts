import type { Proposal } from '../../../../../../contract/gateway/proposal.types'
import { FixAction } from '../../../../../../contract/cases/case-enums.consts'

import type { EvidenceBundle } from '../../../../../../contract/cases/evidence-bundle.types'

/** One detail a fix changes, shown before approving: the new value and, when there was one, the old. */
export interface FixChange {
  readonly label: string
  readonly value: string
  readonly was: string | null
  /** The value is an account number, printed in groups. */
  readonly isAccount: boolean
}

/**
 * What a fix changes about the payment, so the reader sees where the money would go before approving. Only a resend
 * changes details; the other fixes return an empty list.
 * @param proposal - the proposed fix
 * @param evidence - the case evidence, for the original beneficiary
 * @returns one entry per corrected detail
 */
export function fixChanges(proposal: Proposal, evidence: EvidenceBundle): readonly FixChange[] {
  if (proposal.action !== FixAction.ResendCorrected) return []
  const { creditor } = evidence.payment
  const { creditorName, creditorAccount, network } = proposal.params

  return [
    ...(creditorName ? [{ label: 'Beneficiary', value: creditorName, was: creditor.name, isAccount: false }] : []),
    ...(creditorAccount ? [{ label: 'Account', value: creditorAccount, was: creditor.account, isAccount: true }] : []),
    ...(network ? [{ label: 'Network', value: network, was: creditor.network ?? null, isAccount: false }] : []),
  ]
}
