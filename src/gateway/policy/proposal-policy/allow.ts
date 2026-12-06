import { assertNever } from '../../../../contract/errors/assert-never'
import { ApprovalsRequired, PolicyDecisionType } from '../../../../contract/gateway/policy-decision.types'
import { FixAction } from '../../../../contract/cases/case-enums.consts'
import { PaymentStatus } from '../../../../contract/payments/payment.types'
import { isSanctionsHold } from '../sanctions-hold'
import { resendCreditor } from './resend-creditor'
import { majorToMinor } from './major-to-minor'

import type { PolicyDecision } from '../../../../contract/gateway/policy-decision.types'
import type { ResendProposal } from './resend-creditor'
import type { EvidenceBundle } from '../../../../contract/cases/evidence-bundle.types'
import type { Proposal } from '../../../../contract/gateway/proposal.types'

/** At or above this amount, in major units of the payment currency, a money-moving fix needs two approvals. */
export const DUAL_APPROVAL_AMOUNT = 10_000n

export function allowed(approvalsRequired: ApprovalsRequired, reason: string): PolicyDecision {
  return { type: PolicyDecisionType.PolicyAllowed, approvalsRequired, reason }
}

function isAtOrAboveDualApproval(evidence: EvidenceBundle): boolean {
  const { amount, currency } = evidence.payment
  return amount >= majorToMinor(DUAL_APPROVAL_AMOUNT, currency)
}

/** True when the same debtor has no settled payment to the account (and network) the resend would pay. */
function isNewBeneficiary(proposal: ResendProposal, evidence: EvidenceBundle): boolean {
  const { debtor, currency } = evidence.payment
  const { account, network } = resendCreditor(proposal, evidence)

  return !evidence.priorPayments.some(
    (prior) =>
      prior.status === PaymentStatus.Settled &&
      prior.currency === currency &&
      prior.debtor.account === debtor.account &&
      prior.creditor.account === account &&
      prior.creditor.network === network,
  )
}

/** Approval count and its reason, per action. Exhaustive over `FixAction`. */
export function allow(proposal: Proposal, evidence: EvidenceBundle): PolicyDecision {
  switch (proposal.action) {
    case FixAction.Escalate:
      return allowed(ApprovalsRequired.None, 'An escalation needs no approval')
    case FixAction.RequestInfo:
      return allowed(ApprovalsRequired.One, 'No money moves')
    case FixAction.ReturnToSender:
      if (isSanctionsHold(evidence)) {
        return allowed(ApprovalsRequired.Two, 'Releasing the funds of a sanctions match needs two compliance approvals')
      }
      return isAtOrAboveDualApproval(evidence)
        ? allowed(ApprovalsRequired.Two, 'Amount is at or above the dual approval amount')
        : allowed(ApprovalsRequired.One, 'Within limit')
    case FixAction.ResendCorrected:
      if (isNewBeneficiary(proposal, evidence)) {
        return allowed(ApprovalsRequired.Two, 'Resend to a beneficiary never paid successfully before')
      }
      return isAtOrAboveDualApproval(evidence)
        ? allowed(ApprovalsRequired.Two, 'Amount is at or above the dual approval amount')
        : allowed(ApprovalsRequired.One, 'Within limit')
    default:
      return assertNever(proposal)
  }
}
