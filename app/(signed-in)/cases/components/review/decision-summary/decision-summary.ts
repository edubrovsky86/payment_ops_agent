import type { Proposal } from '../../../../../../contract/gateway/proposal.types'
import { FixAction } from '../../../../../../contract/cases/case-enums.consts'
import { assertNever } from '../../../../../../contract/errors/assert-never'
import { formatMoney } from '../../../../../../contract/money/money'

import type { EvidenceBundle } from '../../../../../../contract/cases/evidence-bundle.types'

/** The noun for a fix in sentences ("approve this return") and on its approve button ("Approve return"). */
export const FIX_NOUN: Record<FixAction, string> = {
  [FixAction.ReturnToSender]: 'return',
  [FixAction.ResendCorrected]: 'resend',
  [FixAction.RequestInfo]: 'request',
  [FixAction.Escalate]: 'escalation',
}

/**
 * The fix as one sentence, for the panel's title.
 * @param proposal - the proposed fix
 * @param evidence - the case evidence, for the payment and its parties
 * @returns for example `Return 18,500.00 EUR to Bluebird SAS`
 */
export function fixTitle(proposal: Proposal, evidence: EvidenceBundle): string {
  const { payment } = evidence
  const money = formatMoney({ amount: payment.amount, currency: payment.currency })

  switch (proposal.action) {
    case FixAction.ReturnToSender:
      return `Return ${money} to ${payment.debtor.name}`
    case FixAction.ResendCorrected:
      return `Resend ${money} to ${proposal.params.creditorName ?? payment.creditor.name}`
    case FixAction.RequestInfo:
      return `Ask ${payment.debtor.name} for details`
    case FixAction.Escalate:
      return 'Hand the case to a person'
    default:
      return assertNever(proposal)
  }
}

/**
 * The label of the button that approves the fix, so the action keeps its name from button to confirmation.
 * @param action - the proposed fix
 * @returns for example `Approve return`
 */
export function approveLabel(action: FixAction): string {
  return `Approve ${FIX_NOUN[action]}`
}

/**
 * The message approving the fix sends to the customer, for a request for information.
 * @param proposal - the proposed fix
 * @returns the message, or null when the fix sends none
 */
export function customerMessage(proposal: Proposal): string | null {
  return proposal.action === FixAction.RequestInfo ? proposal.params.message : null
}
