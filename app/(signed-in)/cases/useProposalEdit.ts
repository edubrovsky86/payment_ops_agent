'use client'

import { useCallback } from 'react'

import type { CaseId } from '../../../contract/ids/entityIds'
import type { Proposal } from '../../../contract/gateway/proposal'
import { useApiClient } from '../../api-client/useApiClient'
import { useCaseCall } from './useCaseCall'
import type { ReviewDecisionState } from './reviewDecisionState'

/** State and action of the proposal editor of one case. */
export interface ProposalEdit {
  readonly state: ReviewDecisionState
  readonly submit: (proposal: Proposal) => void
}

/**
 * Sends a human proposal: an edit of the open proposal, or the fix for an escalated case.
 * @param caseId - the case
 * @returns the state and the submit action
 */
export function useProposalEdit(caseId: CaseId): ProposalEdit {
  const client = useApiClient()
  const { state, run } = useCaseCall()

  const submit = useCallback(
    (proposal: Proposal): void => {
      run(JSON.stringify(proposal), (idempotencyKey) => client.submitProposal(caseId, { idempotencyKey, proposal }))
    },
    [client, caseId, run],
  )

  return { state, submit }
}
