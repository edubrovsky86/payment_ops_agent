import { CaseRoute, CaseStatus, FixAction } from '../../../../../../contract/cases/case-enums.consts'
import { ApprovalDecision, ProposalStatus } from '../../../../../../contract/gateway/proposal.types'
import { assertNever } from '../../../../../../contract/errors/assert-never'
import { formatMoney } from '../../../../../../contract/money/money'
import { auditActorText } from '../../../../../components/labels/case-labels'
import { EscalationKind } from '../../../../../../contract/api/case-detail-api.types'

import type { CaseDetail } from '../../../../../../contract/api/case-detail-api.types'

/** What `withAPersonText` reads from the case. */
type WithAPersonCase = Pick<CaseDetail, 'summary' | 'evidence' | 'proposal' | 'screeningMatch' | 'escalation'>

const SENTENCE_END = /[.!?]$/

/** The fix a closed case carried out, in the past tense, and who approved it. */
function closedText({ evidence, proposal }: WithAPersonCase): string {
  if (proposal?.status !== ProposalStatus.Approved)
    return 'This case is closed. The ledger transactions below show what was posted.'
  const { payment } = evidence
  const money = formatMoney({ amount: payment.amount, currency: payment.currency })
  const fix = proposal.proposal
  const done =
    fix.action === FixAction.ReturnToSender
      ? `Returned ${money} to ${payment.debtor.name}.`
      : fix.action === FixAction.ResendCorrected
        ? `Resent ${money} to ${fix.params.creditorName ?? payment.creditor.name}.`
        : 'Closed.'
  const approvers = proposal.approvals
    .filter((approval) => approval.decision === ApprovalDecision.Approve)
    .map((approval) => approval.reviewer)

  return approvers.length > 0 ? `${done} Approved by ${approvers.join(' and ')}.` : done
}

/** Text that already ends a sentence. */
/** Text from the server as a sentence: a capital first letter and a full stop. */
export function sentence(text: string): string {
  const trimmed = text.trim()
  const capitalized = trimmed.charAt(0).toUpperCase() + trimmed.slice(1)

  return SENTENCE_END.test(capitalized) ? capitalized : `${capitalized}.`
}

/**
 * What a case that has no fix waiting for approval is about, and what happens next: what was done on a closed case,
 * why a case is with a person (the compliance form's hint says the money stays held, so this doesn't repeat it), or
 * what the case is waiting for.
 * @param detail - the case
 * @returns one or two sentences
 */
export function withAPersonText(detail: WithAPersonCase): string {
  const { summary, evidence, screeningMatch, escalation } = detail

  if (summary.status === CaseStatus.Closed) return closedText(detail)
  if (screeningMatch) return 'Sanctions screening matched this payment, so a compliance specialist decides.'
  if (evidence.sanctionsHold) return 'A proposed resend matched the sanctions list, so a compliance specialist decides.'
  if (summary.route === CaseRoute.Compliance) {
    return 'The payment was stopped for a compliance reason, so a compliance specialist decides.'
  }

  switch (summary.status) {
    case CaseStatus.New:
      return 'The case is waiting to be picked up.'
    case CaseStatus.Processing:
      return 'The agent is still working on this case.'
    case CaseStatus.AwaitingInfo:
      return 'The customer was asked for details. The case continues when they reply.'
    case CaseStatus.NeedsReview:
      return 'There is no open proposal on this case yet.'
    case CaseStatus.Escalated:
      if (escalation === null) return 'This case was escalated, so an operations specialist chooses a fix.'

      return escalation.kind === EscalationKind.Rejected
        ? `${auditActorText(escalation.actor)} rejected the proposed fix: ${sentence(escalation.reason)} An operations specialist chooses another.`
        : `Escalated by ${auditActorText(escalation.actor)}: ${sentence(escalation.reason)} An operations specialist chooses a fix.`
    default:
      return assertNever(summary.status)
  }
}
