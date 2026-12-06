import { CaseRoute } from '../../../../../../contract/cases/case-enums.consts'
import { ApprovalDecision } from '../../../../../../contract/gateway/proposal.types'
import { FIX_NOUN } from './decision-summary'
import { countWord } from './count-word'

import type { ProposalView } from '../../../../../../contract/api/case-detail-api.types'

/** Who approves a case on each route, singular and plural. */
const APPROVER: Record<CaseRoute, { readonly one: string; readonly many: string }> = {
  [CaseRoute.Rules]: { one: 'operations specialist', many: 'operations specialists' },
  [CaseRoute.Agent]: { one: 'operations specialist', many: 'operations specialists' },
  [CaseRoute.Compliance]: { one: 'compliance specialist', many: 'compliance specialists' },
}

/** What `approvalsSentence` needs: the proposal, the case's route, and who is reading. */
export interface ApprovalsContext {
  readonly view: ProposalView
  readonly route: CaseRoute
  readonly viewer: string
  /** False when the viewer may not approve this proposal (they wrote it, or approved it already). */
  readonly viewerMayApprove: boolean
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
