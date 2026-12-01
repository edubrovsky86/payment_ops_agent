'use client'

import { useId, useState } from 'react'

import { CASE_STATUS_LABEL } from '../../components/caseLabels'
import { Box } from '../../components/primitives/Box'
import { Button } from '../../components/primitives/Button'
import { Field } from '../../components/primitives/Field'
import { Form } from '../../components/primitives/Form'
import { TextArea } from '../../components/primitives/FormControls'
import { Text } from '../../components/primitives/Text'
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
    <Form
      className={styles.controls}
      label="Review decision"
      onSubmit={(event) => {
        event.preventDefault()
        approve()
      }}
    >
      <ApprovalProgress view={proposal} />
      <Field label="Rejection note" hint={{ id: noteHintId, text: 'A note is required to reject.' }}>
        <TextArea value={note} onChange={setNote} rows={NOTE_ROWS} disabled={busy} />
      </Field>
      {approveBlockedReason ? <Text id={blockedId}>Approve is disabled: {approveBlockedReason}</Text> : null}
      <Box className={styles.actions}>
        <Button
          type="button"
          variant="danger"
          disabled={busy || note.trim() === ''}
          aria-describedby={noteHintId}
          onClick={() => reject(note.trim())}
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
      </Box>
      <Text role="status">{state.type === ReviewDecisionStateType.Submitting ? 'Sending decision…' : null}</Text>
      {state.type === ReviewDecisionStateType.Decided ? (
        <Text role="status">Decision recorded. Case is now {CASE_STATUS_LABEL[state.detail.summary.status]}.</Text>
      ) : null}
      {state.type === ReviewDecisionStateType.Failed ? <Text role="alert">{state.message}</Text> : null}
    </Form>
  )
}
