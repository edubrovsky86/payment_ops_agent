'use client'

import { useId, useState } from 'react'

import { MAX_REVIEW_NOTE_LENGTH } from '../../../../../contract/api/caseActionApi.types'
import { useApiClient } from '../../../../api-client/useApiClient'
import { AlertRegion } from '../../../../components/ui/AlertRegion'
import { Button } from '../../../../components/ui/Button'
import { Field } from '../../../../components/ui/Field'
import { TextArea } from '../../../../components/ui/form-controls/TextArea'
import { StatusRegion } from '../../../../components/ui/StatusRegion'
import { ReversalCallStateType, reversalStatusText } from './reversalCall'
import { useReversalCall } from './useReversalCall'

import type { ReversalRequestId } from '../../../../../contract/ids/entityIds.types'

/** Props of `ReversalDecisionForm`. `subject` names what is decided, so each form on the page has its own name. */
interface ReversalDecisionFormProps {
  readonly requestId: ReversalRequestId
  readonly subject: string
}

/** Visible lines of the note. */
const NOTE_ROWS = 2

const NOTE_LABEL = 'Decision note'
const NOTE_HINT = 'Optional to approve, required to reject.'
const REJECT_LABEL = 'Reject'
const APPROVE_LABEL = 'Approve'
const SENDING = 'Sending decision…'

/**
 * Approve or reject one reversal request. The note is optional to approve and required to reject. The gateway refuses
 * the requester's own approval and says so in the alert; the second approval posts the reversal.
 */
export function ReversalDecisionForm({ requestId, subject }: ReversalDecisionFormProps) {
  const client = useApiClient()
  const { state, pending, run } = useReversalCall()
  const [note, setNote] = useState('')
  const hintId = useId()
  const busy = pending || state.type === ReversalCallStateType.Done
  const trimmed = note.trim()
  const canReject = !busy && trimmed !== ''
  const formLabel = `Decide on ${subject}`
  const hint = { id: hintId, text: NOTE_HINT }
  const status = reversalStatusText(pending, state, SENDING)
  const alert = state.type === ReversalCallStateType.Failed ? state.message : ''

  const approve = (): void => {
    run({
      fingerprint: `approve:${requestId}:${trimmed}`,
      send: (idempotencyKey) =>
        client.approveReversal(requestId, { idempotencyKey, ...(trimmed === '' ? {} : { note: trimmed }) }),
    })
  }

  const reject = (): void => {
    run({
      fingerprint: `reject:${requestId}:${trimmed}`,
      send: (idempotencyKey) => client.rejectReversal(requestId, { idempotencyKey, note: trimmed }),
    })
  }

  return (
    <form aria-label={formLabel} action={approve} className="flex flex-col gap-3">
      <Field label={NOTE_LABEL} hint={hint}>
        <TextArea
          value={note}
          onValueChange={setNote}
          rows={NOTE_ROWS}
          maxLength={MAX_REVIEW_NOTE_LENGTH}
          disabled={busy}
        />
      </Field>
      <div className="flex flex-wrap justify-end gap-3">
        <Button type="submit" formAction={reject} variant="danger" disabled={!canReject} aria-describedby={hintId}>
          {REJECT_LABEL}
        </Button>
        <Button type="submit" variant="primary" disabled={busy}>
          {APPROVE_LABEL}
        </Button>
      </div>
      <StatusRegion>{status}</StatusRegion>
      <AlertRegion>{alert}</AlertRegion>
    </form>
  )
}
