'use client'

import { useId, useState } from 'react'

import { MAX_REVERSAL_REASON_LENGTH } from '../../../../../contract/api/reversalApi.types'
import { useApiClient } from '../../../../api-client/useApiClient'
import { AlertRegion } from '../../../../components/ui/AlertRegion'
import { Button } from '../../../../components/ui/Button'
import { Field } from '../../../../components/ui/Field'
import { TextArea } from '../../../../components/ui/form-controls/TextArea'
import { StatusRegion } from '../../../../components/ui/StatusRegion'
import { ReversalCallStateType, reversalStatusText } from './reversalCall'
import { useReversalCall } from './useReversalCall'

import type { TransactionId } from '../../../../../contract/ids/entityIds.types'

/** Visible lines of the reason. */
const REASON_ROWS = 2

const REQUEST_LABEL = 'Request reversal'
const REASON_LABEL = 'Why was this posting a mistake?'
const REASON_HINT = 'Required. Two other reviewers approve the reversal.'
const SENDING = 'Sending request…'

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
  const trimmed = reason.trim()
  const canRequest = !busy && trimmed !== ''
  const formLabel = `Reverse ${transactionId}`
  const hint = { id: hintId, text: REASON_HINT }
  const status = reversalStatusText(pending, state, SENDING)
  const alert = state.type === ReversalCallStateType.Failed ? state.message : ''

  const request = (): void => {
    run({
      fingerprint: `request:${transactionId}:${trimmed}`,
      send: (idempotencyKey) => client.requestReversal({ idempotencyKey, transactionId, reason: trimmed }),
    })
  }

  return (
    <details className="flex flex-col gap-2 text-sm">
      <summary className="cursor-pointer text-muted">{REQUEST_LABEL}</summary>
      <form aria-label={formLabel} action={request} className="flex max-w-md flex-col gap-2">
        <Field label={REASON_LABEL} hint={hint}>
          <TextArea
            value={reason}
            rows={REASON_ROWS}
            maxLength={MAX_REVERSAL_REASON_LENGTH}
            disabled={busy}
            onValueChange={setReason}
          />
        </Field>
        <Button type="submit" variant="danger" className="self-end" disabled={!canRequest} aria-describedby={hintId}>
          {REQUEST_LABEL}
        </Button>
        <StatusRegion>{status}</StatusRegion>
        <AlertRegion>{alert}</AlertRegion>
      </form>
    </details>
  )
}
