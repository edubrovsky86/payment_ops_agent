'use client'

import type { CaseId } from '../../../contract/ids/entityIds'
import type { Proposal } from '../../../contract/gateway/proposal'
import { useApiClient } from '../../api-client/useApiClient'
import { useCaseCall } from './useCaseCall'
import type { CaseChangeState } from './caseChangeState'

/** State and action of the proposal editor of one case. */
export interface ProposalEdit {
  readonly state: CaseChangeState
  readonly pending: boolean
  /** Sends the proposal. Call it from a form action or inside `startTransition`. */
  readonly submit: (proposal: Proposal) => void
}

/**
 * Sends a human proposal: an edit of the open proposal, or the fix for an escalated case.
 * @param caseId - the case
 * @returns the state, the pending flag and the submit action
 */
export function useProposalEdit(caseId: CaseId): ProposalEdit {
  const client = useApiClient()
  const { state, pending, run } = useCaseCall()

  const submit = (proposal: Proposal): void => {
    run({
      subject: null,
      fingerprint: JSON.stringify(proposal),
      send: (idempotencyKey) => client.submitProposal(caseId, { idempotencyKey, proposal }),
    })
  }

  return { state, pending, submit }
}
