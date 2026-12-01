'use client'

import { useRouter } from 'next/navigation'
import { useId, useState } from 'react'

import { CASE_STATUS_LABEL } from '../../../components/caseLabels'
import { AlertRegion } from '../../../components/ui/AlertRegion'
import { StatusRegion } from '../../../components/ui/StatusRegion'
import { Button } from '../../../components/ui/Button'
import { cn } from '../../../components/ui/classNames'
import { Field } from '../../../components/ui/Field'
import { TextArea } from '../../../components/ui/FormControls'
import { SURFACE_CLASS } from '../../../components/ui/Panel'
import { useReviewDecision } from '../useReviewDecision'
import { ApprovalProgress } from './ApprovalProgress'
import { CaseChangeStateType, type CaseChangeState } from '../caseChangeState'

import { MAX_REVIEW_NOTE_LENGTH } from '../../../../contract/api/caseActionApi'

import type { CaseId } from '../../../../contract/ids/entityIds'
import type { ProposalView } from '../../../../contract/api'

/** Visible lines of the rejection note. */
const NOTE_ROWS = 2

/**
 * Props of `ApprovalControls`. `approveBlockedReason` is set when the viewer can't approve (the gateway policy, or
 * they wrote or already approved the proposal). `ownProposal`: the viewer wrote it, so Reject is labelled as
 * withdrawing it.
 */
interface ApprovalControlsProps {
  readonly caseId: CaseId
  readonly proposal: ProposalView
  readonly approveBlockedReason: string | null
  readonly ownProposal?: boolean
}

/**
 * Approve and reject the proposal on screen: the decision names it, so one that changed meanwhile is refused. The
 * note is stored with either decision and is required to reject. Both are real buttons, reachable by keyboard.
 */
export function ApprovalControls({
  caseId,
  proposal,
  approveBlockedReason,
  ownProposal = false,
}: ApprovalControlsProps) {
  const { state, pending, approve, reject } = useReviewDecision({ caseId, proposalId: proposal.id })
  const router = useRouter()
  const [note, setNote] = useState('')
  const [noteFor, setNoteFor] = useState(proposal.id)

  // A note belongs to the proposal it was written for: start empty when the page shows another one.
  if (noteFor !== proposal.id) {
    setNoteFor(proposal.id)
    setNote('')
  }
  const blockedId = useId()
  const noteHintId = useId()
  const busy = pending || state.type === CaseChangeStateType.Decided

  return (
    <form
      aria-label="Review decision"
      action={() => approve(note.trim())}
      className={cn(SURFACE_CLASS, 'flex flex-col gap-3')}
    >
      <ApprovalProgress view={proposal} />
      <Field
        label="Review note"
        hint={{
          id: noteHintId,
          text: ownProposal ? 'Required to withdraw.' : 'Optional to approve, required to reject.',
        }}
      >
        <TextArea
          value={note}
          onValueChange={setNote}
          rows={NOTE_ROWS}
          maxLength={MAX_REVIEW_NOTE_LENGTH}
          disabled={busy}
        />
      </Field>
      {approveBlockedReason ? <p id={blockedId}>Approve is disabled: {approveBlockedReason}</p> : null}
      <div className="flex justify-end gap-3">
        <Button
          type="submit"
          formAction={() => reject(note.trim())}
          variant="danger"
          disabled={busy || note.trim() === ''}
          aria-describedby={noteHintId}
        >
          {ownProposal ? 'Withdraw proposal' : 'Reject'}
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
      <StatusRegion>{decisionStatus(state, pending)}</StatusRegion>
      <AlertRegion>{state.type === CaseChangeStateType.Failed ? state.message : ''}</AlertRegion>
      {state.type === CaseChangeStateType.Failed && state.proposalChanged ? (
        <Button type="button" className="self-start" onClick={() => router.refresh()}>
          Show the current proposal
        </Button>
      ) : null}
    </form>
  )
}

function decisionStatus(state: CaseChangeState, pending: boolean): string {
  if (pending) return 'Sending decision…'
  if (state.type === CaseChangeStateType.Decided) {
    return `Decision recorded. Case is now ${CASE_STATUS_LABEL[state.detail.summary.status]}.`
  }

  return ''
}
