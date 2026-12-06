'use client'

import type { CaseId } from '../../../../../contract/ids/entity-ids.types'
import type { Proposal } from '../../../../../contract/gateway/proposal.types'
import { useApiClient } from '../../../../api-client/use-api-client'
import { notify } from '../../../../components/ui/toaster'
import { useCaseCall } from '../use-case-call'
import type { CaseChangeState } from '../case-change-state'

/** State and action of the proposal editor of one case. */
export interface ProposalEdit {
  readonly state: CaseChangeState
  readonly pending: boolean
  /**
   * Sends the proposal. Call it from a form action or inside `startTransition`. Once the API has stored it, the
   * confirmation says `savedMessage` and `onSaved` runs (the dialog it was edited in closes).
   */
  readonly submit: (proposal: Proposal, saved: { readonly message: string; readonly onSaved?: () => void }) => void
}

/**
 * Sends a human proposal: an edit of the open proposal, or the fix for an escalated case. A confirmation says it was
 * saved; it outlives the page refresh that shows the new proposal.
 * @param caseId - the case
 * @returns the state, the pending flag and the submit action
 */
export function useProposalEdit(caseId: CaseId): ProposalEdit {
  const client = useApiClient()
  const { state, pending, run } = useCaseCall()

  const submit = (proposal: Proposal, saved: { readonly message: string; readonly onSaved?: () => void }): void => {
    run({
      subject: null,
      fingerprint: JSON.stringify(proposal),
      send: async (idempotencyKey) => {
        const after = await client.submitProposal(caseId, { idempotencyKey, proposal })

        notify(saved.message)
        saved.onSaved?.()

        return after
      },
    })
  }

  return { state, pending, submit }
}
