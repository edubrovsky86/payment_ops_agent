'use client'

import { useId, useState } from 'react'

import { CASE_STATUS_LABEL } from '../../../components/caseLabels'
import { AlertRegion } from '../../../components/ui/AlertRegion'
import { Button } from '../../../components/ui/Button'
import { cn } from '../../../components/ui/classNames'
import { Field } from '../../../components/ui/Field'
import { TextArea } from '../../../components/ui/FormControls'
import { SURFACE_CLASS } from '../../../components/ui/Panel'
import { useReviewDecision } from '../useReviewDecision'
import { ApprovalProgress } from './ApprovalProgress'
import { ReviewDecisionStateType, type ReviewDecisionState } from '../reviewDecisionState'

import type { CaseId } from '../../../../contract/ids/entityIds'
import type { ProposalView } from '../../../../contract/api'

/** Visible lines of the rejection note. */
const NOTE_ROWS = 2

/** Props of `ApprovalControls`. `approveBlockedReason` is set when the gateway policy blocks approving. */
interface ApprovalControlsProps {
  readonly caseId: CaseId
  readonly proposal: ProposalView
  readonly approveBlockedReason: string | null
}

/** Approve and reject. Rejecting needs a note. Both are real buttons, reachable and operable by keyboard. */
export function ApprovalControls({ caseId, proposal, approveBlockedReason }: ApprovalControlsProps) {
  const { state, pending, approve, reject } = useReviewDecision(caseId)
  const [note, setNote] = useState('')
  const blockedId = useId()
  const noteHintId = useId()
  const busy = pending || state.type === ReviewDecisionStateType.Decided

  return (
    <form aria-label="Review decision" action={approve} className={cn(SURFACE_CLASS, 'flex flex-col gap-3')}>
      <ApprovalProgress view={proposal} />
      <Field label="Rejection note" hint={{ id: noteHintId, text: 'A note is required to reject.' }}>
        <TextArea value={note} onValueChange={setNote} rows={NOTE_ROWS} disabled={busy} />
      </Field>
      {approveBlockedReason ? (
        <p id={blockedId} className="my-3.75">
          Approve is disabled: {approveBlockedReason}
        </p>
      ) : null}
      <div className="flex justify-end gap-3">
        <Button
          type="submit"
          formAction={() => reject(note.trim())}
          variant="danger"
          disabled={busy || note.trim() === ''}
          aria-describedby={noteHintId}
        >
          Reject
        </Button>
        <Button
          type="submit"
          variant="primary"
          disabled={busy || approveBlockedReason !== null}
          aria-describedby={approveBlockedReason ? blockedId : undefined}
        >
          Approve
        </Button>
      </div>
      <p role="status" className="my-3.75">
        {decisionStatus(state, pending)}
      </p>
      <AlertRegion className="my-3.75">
        {state.type === ReviewDecisionStateType.Failed ? state.message : ''}
      </AlertRegion>
    </form>
  )
}

function decisionStatus(state: ReviewDecisionState, pending: boolean): string {
  if (pending) return 'Sending decision…'
  if (state.type === ReviewDecisionStateType.Decided) {
    return `Decision recorded. Case is now ${CASE_STATUS_LABEL[state.detail.summary.status]}.`
  }

  return ''
}
