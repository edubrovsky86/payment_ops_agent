import type { Transaction } from 'kysely'
import type { DB } from '../db/schema'
import type { CreatePaymentRequest } from '../payments'
import type { EvidenceBundle } from '../../contract/cases/evidenceBundle'
import type { PaymentId, ProposalId } from '../../contract/ids/entityIds'
import type { FixAction } from '../../contract/cases/fixAction'
import type { Proposal } from '../../contract/gateway/proposal'

type ResendProposal = Extract<Proposal, { action: typeof FixAction.ResendCorrected }>

/** Creates the payment of a `resend_corrected` fix. The payments module implements it when the gateway is wired. */
export interface ResendPaymentCreator {
  /**
   * Stores the new payment in status `created` inside the gateway's database transaction, so it commits or rolls
   * back with the posting. It posts nothing and does not contact the rail: the gateway moves the money from
   * suspense to holds, and the caller sends the payment to the rail afterwards. Repeating an `idempotencyKey`
   * returns the payment stored first.
   * @param request - the corrected payment, with `resendsPaymentId` set
   * @param trx - the gateway's open transaction
   * @returns the id of the new payment
   */
  createResend(request: CreatePaymentRequest, trx: Transaction<DB>): Promise<PaymentId>
}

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
  const network = proposal.params.network ?? payment.creditor.network

  return {
    idempotencyKey: `proposal:${proposalId}:resend`,
    rail: payment.rail,
    debitAccountId: debtorAccount.accountId,
    amount: payment.amount,
    currency: payment.currency,
    debtor: payment.debtor,
    creditor: {
      name: proposal.params.creditorName ?? payment.creditor.name,
      account: proposal.params.creditorAccount ?? payment.creditor.account,
      ...(network === undefined ? {} : { network }),
    },
    remittanceText: payment.remittanceText,
    resendsPaymentId: payment.id,
  }
}
