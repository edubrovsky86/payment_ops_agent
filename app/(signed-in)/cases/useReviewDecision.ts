'use client'

import { useState } from 'react'

import type { CaseId, ProposalId } from '../../../contract/ids/entityIds'
import { useApiClient } from '../../api-client/useApiClient'
import { useCaseCall } from './useCaseCall'
import { IDLE_CASE_CHANGE, type CaseChangeState } from './caseChangeState'

/** State and actions of the approve and reject controls of one case. Call the actions from a form action. */
export interface ReviewDecision {
  readonly state: CaseChangeState
  readonly pending: boolean
  /** Approves, with the reviewer's note when there is one (an empty note is not sent). */
  readonly approve: (note: string) => void
  readonly reject: (note: string) => void
}

/** What the reviewer decides on: the case, and the proposal shown to them. */
export interface ReviewedProposal {
  readonly caseId: CaseId
  readonly proposalId: ProposalId
}

/**
 * Sends the reviewer's decision on the proposal they see. The gateway acts on that proposal only, so a decision on
 * one that changed meanwhile is refused instead of landing on the newer version. Once the page shows another
 * proposal, the outcome of a decision on the earlier one no longer applies, and the state reads as idle.
 * @param reviewed - the case and the proposal on screen
 * @returns the decision state, the pending flag and the two actions
 */
export function useReviewDecision({ caseId, proposalId }: ReviewedProposal): ReviewDecision {
  const client = useApiClient()
  const { state, pending, run } = useCaseCall()
  const [sentFor, setSentFor] = useState<ProposalId | null>(null)
  const current = sentFor === null || sentFor === proposalId ? state : IDLE_CASE_CHANGE

  const approve = (note: string): void => {
    setSentFor(proposalId)
    run(`approve:${proposalId}:${note}`, (idempotencyKey) =>
      client.approveCase(caseId, { idempotencyKey, proposalId, ...(note === '' ? {} : { note }) }),
    )
  }

  const reject = (note: string): void => {
    setSentFor(proposalId)
    run(`reject:${proposalId}:${note}`, (idempotencyKey) =>
      client.rejectCase(caseId, { idempotencyKey, proposalId, note }),
    )
  }

  return { state: current, pending, approve, reject }
}
