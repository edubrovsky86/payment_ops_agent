'use client'

import { useId, useState } from 'react'

import { MAX_REVIEW_NOTE_LENGTH } from '../../../../../contract/api/case-action-api.types'
import { useApiClient } from '../../../../api-client/use-api-client'
import { AlertRegion } from '../../../../components/ui/alert-region'
import { Button } from '../../../../components/ui/button'
import { Field } from '../../../../components/ui/field'
import { TextArea } from '../../../../components/ui/form-controls/text-area'
import { StatusRegion } from '../../../../components/ui/status-region'
import { ReversalCallStateType, reversalOutcomeText } from './reversal-call'
import { useReversalCall } from './use-reversal-call'

import type { ReversalRequestId } from '../../../../../contract/ids/entity-ids.types'

/** Props of `ReversalDecisionForm`. `subject` names what is decided, so each form on the page has its own name. */
interface ReversalDecisionFormProps {
  readonly requestId: ReversalRequestId
  readonly subject: string
}

/** Visible lines of the note. */
const NOTE_ROWS = 2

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
    <form aria-label={`Decide on ${subject}`} action={approve} className="flex flex-col gap-3">
      <Field label="Decision note" hint={{ id: hintId, text: 'Optional to approve, required to reject.' }}>
        <TextArea
          value={note}
          onValueChange={setNote}
          rows={NOTE_ROWS}
          maxLength={MAX_REVIEW_NOTE_LENGTH}
          disabled={busy}
        />
      </Field>
      <div className="flex flex-wrap justify-end gap-3">
        <Button
          type="submit"
          formAction={reject}
          variant="danger"
          disabled={busy || trimmed === ''}
          aria-describedby={hintId}
        >
          Reject
        </Button>
        <Button type="submit" variant="primary" disabled={busy}>
          Approve
        </Button>
      </div>
      <StatusRegion>
        {pending
          ? 'Sending decision…'
          : state.type === ReversalCallStateType.Done
            ? reversalOutcomeText(state.request)
            : ''}
      </StatusRegion>
      <AlertRegion>{state.type === ReversalCallStateType.Failed ? state.message : ''}</AlertRegion>
    </form>
  )
}
