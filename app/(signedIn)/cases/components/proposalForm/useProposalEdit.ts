'use client'

import type { CaseId, ProposalId } from '../../../../../contract/ids/entityIds.types'
import type { Proposal } from '../../../../../contract/gateway/proposal.types'
import { useApiClient } from '../../../../apiClient/useApiClient'
import { notify } from '../../../../components/ui/Toaster'
import { useCaseCall } from '../useCaseCall'
import type { CaseChangeState } from '../caseChangeState'

/** State and action of the proposal editor of one case. */
export interface ProposalEdit {
  readonly state: CaseChangeState
  readonly pending: boolean
  /**
   * Sends the proposal. Call it from a form action or inside `startTransition`. Once the API has stored it, the
   * confirmation says `savedMessage` and `onSaved` runs (the dialog it was edited in closes). `onSettled` runs when
   * the call ends, stored or not.
   */
  readonly submit: (proposal: Proposal, saved: SaveCallbacks) => void
}

/** What a save says once stored, and who is told when it is stored or ends. */
interface SaveCallbacks {
  readonly message: string
  readonly onSaved?: () => void
  readonly onSettled?: () => void
}

/**
 * Sends a human proposal: an edit of the open proposal, or the fix for an escalated case. A confirmation says it was
 * saved; it outlives the page refresh that shows the new proposal.
 * @param caseId - the case
 * @param replacesProposalId - the open proposal the edit started from, or `null` for none. The API refuses the edit
 * if another proposal is open by now.
 * @returns the state, the pending flag and the submit action
 */
export function useProposalEdit(caseId: CaseId, replacesProposalId: ProposalId | null): ProposalEdit {
  const client = useApiClient()
  const { state, pending, run } = useCaseCall()

  const submit = (proposal: Proposal, saved: SaveCallbacks): void => {
    run({
      subject: null,
      fingerprint: JSON.stringify({ replacesProposalId, proposal }),
      send: async (idempotencyKey) => {
        try {
          const after = await client.submitProposal(caseId, { idempotencyKey, replacesProposalId, proposal })

          notify(saved.message)
          saved.onSettled?.()
          saved.onSaved?.()

          return after
        } catch (error) {
          saved.onSettled?.()
          throw error
        }
      },
    })
  }

  return { state, pending, submit }
}
