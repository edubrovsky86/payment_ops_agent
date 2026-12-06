import { UnreachableError } from '../../../contract/errors/app.errors'
import { assertNever } from '../../../contract/errors/assert-never'
import { transferEntries } from '../../ledger'
import { CaseStatus, FixAction } from '../../../contract/cases/case-enums'
import { LedgerReason } from '../../../contract/ledger/ledger-enums'
import { resendCreditor } from '../policy/proposal-policy'

import type { LedgerEntry } from '../../ledger'
import type { CreatePaymentRequest } from '../../payments'
import type { EvidenceBundle } from '../../../contract/cases/evidence-bundle'
import type { ProposalId } from '../../../contract/ids/entity-ids'
import type { Proposal } from '../../../contract/gateway/proposal'
import type { OpenProposal } from './decisions/open-proposal'
import type { SuspenseAndHoldAccounts } from '../../ledger'

/** Tag of `FixPreview`. */
export const FixPreviewType = {
  FixPreview: 'fixPreview',
} as const

/** The dry run of a proposal. */
export interface FixPreview {
  readonly type: typeof FixPreviewType.FixPreview
  readonly entries: readonly LedgerEntry[]
}

type ResendProposal = Extract<Proposal, { action: typeof FixAction.ResendCorrected }>

/** The entries of a fix and why they are posted. */
export interface FixPosting {
  readonly reason: LedgerReason
  readonly entries: readonly LedgerEntry[]
}

/** What carrying out an approved fix does. */
export type FixPlan = ReturnFix | ResendFix | InfoRequestFix

/** Tags of `FixPlan`. */
export const FixPlanType = {
  ReturnFix: 'returnFix',
  ResendFix: 'resendFix',
  InfoRequestFix: 'infoRequestFix',
} as const

/** `return_to_sender`: post the fix with the failed payment as reference, and close the case. */
export interface ReturnFix {
  readonly type: typeof FixPlanType.ReturnFix
  readonly posting: FixPosting
  readonly caseStatus: typeof CaseStatus.Closed
}

/** `resend_corrected`: create the corrected payment, post the fix with it as reference, and close the case. */
export interface ResendFix {
  readonly type: typeof FixPlanType.ResendFix
  readonly resend: CreatePaymentRequest
  readonly posting: FixPosting
  readonly caseStatus: typeof CaseStatus.Closed
}

/** `request_info`: no money moves and the case waits for the customer. */
export interface InfoRequestFix {
  readonly type: typeof FixPlanType.InfoRequestFix
  readonly caseStatus: typeof CaseStatus.AwaitingInfo
}

/**
 * Works out what a fix posts (src/ledger/README.md, Postings). The dry run shows this result and the approval posts
 * it, so what a reviewer sees is what is posted.
 * @param action - the fix
 * @param evidence - the case evidence: the failed payment and the customer account that paid
 * @param railAccounts - the suspense and holds accounts of the payment's rail
 * @returns the posting, or `undefined` for a fix that moves no money
 */
export function planFixPosting(
  action: FixAction,
  evidence: EvidenceBundle,
  railAccounts: SuspenseAndHoldAccounts,
): FixPosting | undefined {
  const { payment, debtorAccount } = evidence
  const customerAccount = debtorAccount.accountId
  const money = { amount: payment.amount, currency: payment.currency }

  switch (action) {
    case FixAction.ReturnToSender:
      return {
        reason: LedgerReason.FixReturnToSender,
        entries: transferEntries({ from: railAccounts.suspense, to: customerAccount }, money),
      }
    case FixAction.ResendCorrected:
      return {
        reason: LedgerReason.FixResendCorrected,
        entries: transferEntries({ from: railAccounts.suspense, to: railAccounts.holds }, money),
      }
    case FixAction.RequestInfo:
    case FixAction.Escalate:
      return undefined
    default:
      return assertNever(action)
  }
}

function postingOf(action: FixAction, evidence: EvidenceBundle, railAccounts: SuspenseAndHoldAccounts): FixPosting {
  const posting = planFixPosting(action, evidence, railAccounts)

  if (posting === undefined) throw new UnreachableError('A fix that posts needs entries')

  return posting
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

/**
 * Works out what the last approval of a proposal carries out. Pure.
 * @param open - the approved proposal with real values
 * @param railAccounts - the suspense and holds accounts of the payment's rail
 * @returns the posting, the payment to create and the case status the fix leads to
 * @throws UnreachableError for `escalate`, which is never approved
 */
export function planFix(open: OpenProposal, railAccounts: SuspenseAndHoldAccounts): FixPlan {
  const { real } = open
  const { evidence } = open.record

  switch (real.action) {
    case FixAction.ReturnToSender:
      return {
        type: FixPlanType.ReturnFix,
        posting: postingOf(real.action, evidence, railAccounts),
        caseStatus: CaseStatus.Closed,
      }
    case FixAction.ResendCorrected:
      return {
        type: FixPlanType.ResendFix,
        resend: buildResendRequest(evidence, real, open.stored.id),
        posting: postingOf(real.action, evidence, railAccounts),
        caseStatus: CaseStatus.Closed,
      }
    case FixAction.RequestInfo:
      return { type: FixPlanType.InfoRequestFix, caseStatus: CaseStatus.AwaitingInfo }
    case FixAction.Escalate:
      throw new UnreachableError('An escalation needs no approval')
    default:
      return assertNever(real)
  }
}

/**
 * The dry run of a proposal: the entries its approval would post, empty for a fix that moves no money.
 * @param open - the proposal with real values
 * @param railAccounts - the suspense and holds accounts of the payment's rail
 */
export function previewFix(open: OpenProposal, railAccounts: SuspenseAndHoldAccounts): FixPreview {
  const posting = planFixPosting(open.real.action, open.record.evidence, railAccounts)

  return { type: FixPreviewType.FixPreview, entries: posting?.entries ?? [] }
}
