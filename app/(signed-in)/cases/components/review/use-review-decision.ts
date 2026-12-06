'use client'

import type { FixAction } from '../../../../../contract/cases/case-enums.consts'
import type { CaseId, ProposalId } from '../../../../../contract/ids/entity-ids.types'
import { notify } from '../../../../components/ui/toaster'
import { decisionMessage, ReviewOutcome } from './decision-summary/decision-message'
import { useApiClient } from '../../../../api-client/use-api-client'
import { useCaseCall } from '../use-case-call'
import { CaseChangeStateType, IDLE_CASE_CHANGE, type CaseChangeState } from '../case-change-state'

/** State and actions of the approve and reject controls of one case. Call the actions from a form action. */
export interface ReviewDecision {
  readonly state: CaseChangeState
  readonly pending: boolean
  /** Approves, with the reviewer's note when there is one (an empty note is not sent). */
  readonly approve: (note: string) => void
  readonly reject: (note: string) => void
}

/** What the reviewer decides on: the case, the proposal shown to them, its fix, and whether they wrote it. */
export interface ReviewedProposal {
  readonly caseId: CaseId
  readonly proposalId: ProposalId
  readonly action: FixAction
  /** The reviewer wrote the proposal, so rejecting it withdraws it. */
  readonly ownProposal: boolean
}

/**
 * Sends the reviewer's decision on the proposal they see. The gateway acts on that proposal only, so a decision on
 * one that changed meanwhile is refused instead of landing on the newer version. The outcome of a decision on
 * another proposal than the one on screen no longer applies, so the state reads as idle. When the API accepts a
 * decision, a confirmation says what happened; it outlives the page refresh that shows the new state.
 * @param reviewed - the case and the proposal on screen
 * @returns the decision state, the pending flag and the two actions
 */
export function useReviewDecision({ caseId, proposalId, action, ownProposal }: ReviewedProposal): ReviewDecision {
  const client = useApiClient()
  const { state, pending, run } = useCaseCall()
  const current = state.type === CaseChangeStateType.Idle || state.subject === proposalId ? state : IDLE_CASE_CHANGE

  const approve = (note: string): void => {
    run({
      subject: proposalId,
      fingerprint: `approve:${proposalId}:${note}`,
      send: async (idempotencyKey) => {
        const after = await client.approveCase(caseId, { idempotencyKey, proposalId, ...(note === '' ? {} : { note }) })

        notify(decisionMessage(ReviewOutcome.Approved, action, after))

        return after
      },
    })
  }

  const reject = (note: string): void => {
    run({
      subject: proposalId,
      fingerprint: `reject:${proposalId}:${note}`,
      send: async (idempotencyKey) => {
        const after = await client.rejectCase(caseId, { idempotencyKey, proposalId, note })

        notify(decisionMessage(ownProposal ? ReviewOutcome.Withdrawn : ReviewOutcome.Rejected, action, after))

        return after
      },
    })
  }

  return { state: current, pending, approve, reject }
}
