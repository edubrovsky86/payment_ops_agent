import type { FixAction } from '../../../../contract/cases/case-enums.consts'
import { resendCreditor } from '../../policy/proposal-policy/resend-creditor'

import type { CreatePaymentRequest } from '../../../payments'
import type { EvidenceBundle } from '../../../../contract/cases/evidence-bundle.types'
import type { ProposalId } from '../../../../contract/ids/entity-ids.types'
import type { Proposal } from '../../../../contract/gateway/proposal.types'

export type ResendProposal = Extract<Proposal, { action: typeof FixAction.ResendCorrected }>

/**
 * Builds the corrected payment of a resend: same amount, currency, rail, debtor and remittance text, with the
 * corrected creditor details from the proposal. Pure.
 * @param evidence - the case evidence, which holds the failed payment
 * @param proposal - a resend proposal with real values
 * @param proposalId - the proposal, which gives the idempotency key
 * @returns the request for the new payment
 */
export function buildResendRequest(
  evidence: EvidenceBundle,
  proposal: ResendProposal,
  proposalId: ProposalId,
): CreatePaymentRequest {
  const { payment, debtorAccount } = evidence

  return {
    idempotencyKey: `proposal:${proposalId}:resend`,
    rail: payment.rail,
    debitAccountId: debtorAccount.accountId,
    amount: payment.amount,
    currency: payment.currency,
    debtor: payment.debtor,
    // The same beneficiary policy screened, so what is paid is what was screened.
    creditor: resendCreditor(proposal, evidence),
    remittanceText: payment.remittanceText,
    resendsPaymentId: payment.id,
  }
}
