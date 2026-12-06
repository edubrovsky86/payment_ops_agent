import { CaseRoute, CaseStatus, FixAction } from '../../../../../contract/cases/case-enums'
import { ApprovalDecision, ProposalSource, type Proposal } from '../../../../../contract/gateway/proposal'
import { CONFIDENCE_LABEL } from '../../../../components/labels/case-labels'
import { assertNever } from '../../../../../contract/errors/assert-never'
import { formatMoney } from '../../../../../contract/money/money'
import { toMinorUnits } from '../../../../../contract/money/minor-units'
import { accountDisplayName } from '../../../../components/labels/ledger-labels'

import type { CaseDetail, LedgerPreview, ProposalView } from '../../../../../contract/api/case-detail-api'
import type { EvidenceBundle } from '../../../../../contract/cases/evidence-bundle'
import type { Currency } from '../../../../../contract/money/currency'
import type { MinorUnits } from '../../../../../contract/money/minor-units'

/*
 * The words of the decision panel: what the fix does, who proposed it, what it posts, and how far its approvals are.
 * Pure functions of the case, so the panel only lays them out.
 */

/** Tags of `PostingDirection`: money leaving an account or entering one. */
export const PostingDirection = { Leaves: 'leaves', Enters: 'enters' } as const
export type PostingDirection = (typeof PostingDirection)[keyof typeof PostingDirection]

/** One line of what a fix posts, with the account by name and the amount without its sign. */
export interface PostingLine {
  readonly direction: PostingDirection
  readonly account: string
  readonly amount: MinorUnits
  readonly currency: Currency
}

/** The noun for a fix in sentences ("approve this return") and on its approve button ("Approve return"). */
const FIX_NOUN: Record<FixAction, string> = {
  [FixAction.ReturnToSender]: 'return',
  [FixAction.ResendCorrected]: 'resend',
  [FixAction.RequestInfo]: 'request',
  [FixAction.Escalate]: 'escalation',
}

/** Who approves a case on each route, singular and plural. */
const APPROVER: Record<CaseRoute, { readonly one: string; readonly many: string }> = {
  [CaseRoute.Rules]: { one: 'operations specialist', many: 'operations specialists' },
  [CaseRoute.Agent]: { one: 'operations specialist', many: 'operations specialists' },
  [CaseRoute.Compliance]: { one: 'compliance specialist', many: 'compliance specialists' },
}

/** Small counts read better as words. */
const COUNT_WORD: Readonly<Record<number, string>> = { 1: 'One', 2: 'Two', 3: 'Three' }

/** One detail a fix changes, shown before approving: the new value and, when there was one, the old. */
export interface FixChange {
  readonly label: string
  readonly value: string
  readonly was: string | null
  /** The value is an account number, printed in groups. */
  readonly isAccount: boolean
}

/** What `approvalsSentence` needs: the proposal, the case's route, and who is reading. */
export interface ApprovalsContext {
  readonly view: ProposalView
  readonly route: CaseRoute
  readonly viewer: string
  /** False when the viewer may not approve this proposal (they wrote it, or approved it already). */
  readonly viewerMayApprove: boolean
}

/** Tags of `ReviewOutcome`: what the reviewer did. */
export const ReviewOutcome = { Approved: 'approved', Rejected: 'rejected', Withdrawn: 'withdrawn' } as const

export type ReviewOutcome = (typeof ReviewOutcome)[keyof typeof ReviewOutcome]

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

/** The model and prompt version behind an agent proposal, in brackets, leaving out what wasn't recorded. */
function agentProvenance(view: ProposalView): string {
  const parts = [view.model, view.promptVersion ? `prompt ${view.promptVersion}` : null].filter((part) => part !== null)

  return parts.length > 0 ? ` (${parts.join(', ')})` : ''
}

/**
 * Who proposed the fix and how sure they were. For the agent, also the model and prompt version that produced it.
 * @param view - the stored proposal
 * @returns for example `Proposed by the rules, high confidence`
 */
export function proposedBy(view: ProposalView): string {
  const confidence = `${CONFIDENCE_LABEL[view.proposal.confidence].toLowerCase()} confidence`

  switch (view.source) {
    case ProposalSource.Rules:
      return `Proposed by the rules, ${confidence}`
    case ProposalSource.Agent:
      return `Proposed by the agent${agentProvenance(view)}, ${confidence}`
    case ProposalSource.Human:
      return `Proposed by ${view.author}, ${confidence}`
    default:
      return assertNever(view.source)
  }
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

/**
 * The message approving the fix sends to the customer, for a request for information.
 * @param proposal - the proposed fix
 * @returns the message, or null when the fix sends none
 */
export function customerMessage(proposal: Proposal): string | null {
  return proposal.action === FixAction.RequestInfo ? proposal.params.message : null
}

/**
 * What the fix posts, as lines that say which account the money leaves and which it enters.
 * @param preview - the dry run of the fix
 * @param evidence - the case evidence, for the customer account's holder
 * @returns one line per entry, in the dry run's order
 */
export function postingLines(preview: LedgerPreview, evidence: EvidenceBundle): readonly PostingLine[] {
  return preview.entries.map((entry) => ({
    direction: entry.amount < 0n ? PostingDirection.Leaves : PostingDirection.Enters,
    // The debited account belongs to the payment's debtor, whose name the payment carries (the account record may
    // only know its id).
    account: accountDisplayName(entry.accountId, entry.accountName, {
      accountId: evidence.debtorAccount.accountId,
      holderName: evidence.payment.debtor.name,
    }),
    amount: toMinorUnits(entry.amount < 0n ? 0n - entry.amount : entry.amount),
    currency: entry.currency,
  }))
}

function countWord(count: number): string {
  return COUNT_WORD[count] ?? String(count)
}

/**
 * How far the approvals are, in one or two plain sentences.
 * @param context - the proposal, the route and the reader
 * @returns for example `Two operations specialists must approve this return. You would be the first.`
 */
export function approvalsSentence({ view, route, viewer, viewerMayApprove }: ApprovalsContext): string {
  const approver = APPROVER[route]
  const noun = FIX_NOUN[view.proposal.action]
  const approvedBy = view.approvals
    .filter((approval) => approval.decision === ApprovalDecision.Approve)
    .map((approval) => approval.reviewer)
  const missing = view.approvalsRequired - approvedBy.length

  if (approvedBy.length === 0) {
    const count = view.approvalsRequired
    const who = count === 1 ? `${countWord(count)} ${approver.one}` : `${countWord(count)} ${approver.many}`
    const first = count > 1 && viewerMayApprove ? ' You would be the first.' : ''

    return `${who} must approve this ${noun}.${first}`
  }

  const done = approvedBy.map((name) => (name === viewer ? 'You' : name)).join(' and ')
  const rest = missing === 1 ? `One more ${approver.one}` : `${countWord(missing)} more ${approver.many}`

  return `${done} approved. ${rest} must approve it.`
}

/** What an approval led to: the fix carried out (or sent, for a resend), a request sent, or more approvals needed. */
function approvedMessage(capitalized: string, action: FixAction, after: CaseDetail): string {
  if (after.summary.status === CaseStatus.Closed) {
    return `${capitalized} approved and ${action === FixAction.ResendCorrected ? 'sent' : 'carried out'}.`
  }
  if (after.summary.status === CaseStatus.AwaitingInfo)
    return "Request approved. The case waits for the customer's reply."

  const remaining = after.proposal
    ? after.proposal.approvalsRequired -
      after.proposal.approvals.filter((approval) => approval.decision === ApprovalDecision.Approve).length
    : 0

  return remaining > 0
    ? `Your approval is recorded. ${countWord(remaining)} more ${remaining === 1 ? 'is' : 'are'} needed.`
    : 'Your approval is recorded.'
}

/**
 * The confirmation shown after a decision, using the same words as the button that made it.
 * @param outcome - what the reviewer did
 * @param action - the fix decided on
 * @param after - the case as the API returned it after the decision
 * @returns for example `Return approved and carried out.`
 */
export function decisionMessage(outcome: ReviewOutcome, action: FixAction, after: CaseDetail): string {
  const noun = FIX_NOUN[action]
  const capitalized = noun.charAt(0).toUpperCase() + noun.slice(1)

  switch (outcome) {
    case ReviewOutcome.Approved:
      return approvedMessage(capitalized, action, after)
    case ReviewOutcome.Rejected:
      return `${capitalized} rejected. The case is escalated so someone can choose a different fix.`
    case ReviewOutcome.Withdrawn:
      return 'Your proposal is withdrawn. The case is escalated so someone can choose a different fix.'
    default:
      return assertNever(outcome)
  }
}
