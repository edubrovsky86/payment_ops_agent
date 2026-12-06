import { CaseStatus, FixAction } from '../../../../../../contract/cases/case-enums.consts'
import { ApprovalDecision } from '../../../../../../contract/gateway/proposal.types'
import { assertNever } from '../../../../../../contract/errors/assert-never'
import { FIX_NOUN } from './decision-summary'
import { countWord } from './count-word'

import type { CaseDetail } from '../../../../../../contract/api/case-detail-api.types'

/** Tags of `ReviewOutcome`: what the reviewer did. */
export const ReviewOutcome = { Approved: 'approved', Rejected: 'rejected', Withdrawn: 'withdrawn' } as const

export type ReviewOutcome = (typeof ReviewOutcome)[keyof typeof ReviewOutcome]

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
