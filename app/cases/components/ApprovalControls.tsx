'use client'

import { useId, useState } from 'react'

import { CASE_STATUS_LABEL } from '../../components/caseLabels'
import { useReviewDecision } from '../useReviewDecision'
import { ApprovalProgress } from './ApprovalProgress'
import styles from './ApprovalControls.module.css'
import { ReviewDecisionStateType } from '../reviewDecisionState'

import type { CaseId } from '../../../contract/ids/entityIds'
import type { ProposalView } from '../../../contract/api'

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
  const { state, approve, reject } = useReviewDecision(caseId)
  const [note, setNote] = useState('')
  const blockedId = useId()
  const noteHintId = useId()
  const busy = state.type === ReviewDecisionStateType.Submitting || state.type === ReviewDecisionStateType.Decided

  return (
    <form
      className={styles.controls}
      aria-label="Review decision"
      onSubmit={(event) => {
        event.preventDefault()
        approve()
      }}
    >
      <ApprovalProgress view={proposal} />
      <label className={styles.field}>
        Rejection note
        <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={NOTE_ROWS} disabled={busy} />
        <span id={noteHintId} className={styles.hint}>
          A note is required to reject.
        </span>
      </label>
      {approveBlockedReason ? <p id={blockedId}>Approve is disabled: {approveBlockedReason}</p> : null}
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.reject}
          disabled={busy || note.trim() === ''}
          aria-describedby={noteHintId}
          onClick={() => reject(note.trim())}
        >
          Reject
        </button>
        <button
          type="submit"
          className={styles.approve}
          disabled={busy || approveBlockedReason !== null}
          aria-describedby={approveBlockedReason ? blockedId : undefined}
        >
          Approve
        </button>
      </div>
      <p role="status">{state.type === ReviewDecisionStateType.Submitting ? 'Sending decision…' : null}</p>
      {state.type === ReviewDecisionStateType.Decided ? (
        <p role="status">Decision recorded. Case is now {CASE_STATUS_LABEL[state.detail.summary.status]}.</p>
      ) : null}
      {state.type === ReviewDecisionStateType.Failed ? <p role="alert">{state.message}</p> : null}
    </form>
  )
}
