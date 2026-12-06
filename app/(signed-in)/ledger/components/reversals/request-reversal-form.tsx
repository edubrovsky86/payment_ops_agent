'use client'

import { useId, useState } from 'react'

import { MAX_REVERSAL_REASON_LENGTH } from '../../../../../contract/api/reversal-api.types'
import { useApiClient } from '../../../../api-client/use-api-client'
import { AlertRegion } from '../../../../components/ui/alert-region'
import { Button } from '../../../../components/ui/button'
import { Field } from '../../../../components/ui/field'
import { TextArea } from '../../../../components/ui/form-controls/text-area'
import { StatusRegion } from '../../../../components/ui/status-region'
import { ReversalCallStateType, reversalOutcomeText } from './reversal-call'
import { useReversalCall } from './use-reversal-call'

import type { TransactionId } from '../../../../../contract/ids/entity-ids.types'

/** Visible lines of the reason. */
const REASON_ROWS = 2

/**
 * Asks for a funding posting to be reversed, with the reason it was a mistake. Folded away until opened, so the
 * transaction list stays short. The gateway decides whether it may be reversed; its refusal shows in the alert.
 */
export function RequestReversalForm({ transactionId }: { transactionId: TransactionId }) {
  const client = useApiClient()
  const { state, pending, run } = useReversalCall()
  const [reason, setReason] = useState('')
  const hintId = useId()
  const busy = pending || state.type === ReversalCallStateType.Done

  const request = (): void => {
    const trimmed = reason.trim()

    run({
      fingerprint: `request:${transactionId}:${trimmed}`,
      send: (idempotencyKey) => client.requestReversal({ idempotencyKey, transactionId, reason: trimmed }),
    })
  }

  return (
    <details className="flex flex-col gap-2 text-sm">
      <summary className="cursor-pointer text-muted">Request reversal</summary>
      <form aria-label={`Reverse ${transactionId}`} action={request} className="flex max-w-md flex-col gap-2">
        <Field
          label="Why was this posting a mistake?"
          hint={{ id: hintId, text: 'Required. Two other reviewers approve the reversal.' }}
        >
          <TextArea
            value={reason}
            rows={REASON_ROWS}
            maxLength={MAX_REVERSAL_REASON_LENGTH}
            disabled={busy}
            onValueChange={setReason}
          />
        </Field>
        <Button
          type="submit"
          variant="danger"
          className="self-end"
          disabled={busy || reason.trim() === ''}
          aria-describedby={hintId}
        >
          Request reversal
        </Button>
        <StatusRegion>
          {pending
            ? 'Sending request…'
            : state.type === ReversalCallStateType.Done
              ? reversalOutcomeText(state.request)
              : ''}
        </StatusRegion>
        <AlertRegion>{state.type === ReversalCallStateType.Failed ? state.message : ''}</AlertRegion>
      </form>
    </details>
  )
}
