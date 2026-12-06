'use client'

import { useId, useState } from 'react'
import { MAX_REVIEW_NOTE_LENGTH } from '../../../../../../contract/api/case-action-api.types'
import { Button } from '../../../../../components/ui/button'
import { Field } from '../../../../../components/ui/field'
import { TextArea } from '../../../../../components/ui/form-controls/text-area'

/** Props of `RejectStep`. */
interface RejectStepProps {
  readonly ownProposal: boolean
  readonly busy: boolean
  readonly onReject: (reason: string) => void
  readonly onCancel: () => void
}

export const REASON_ROWS = 3

/** The second step of rejecting: why (required), then Cancel or the final Reject. */
export function RejectStep({ ownProposal, busy, onReject, onCancel }: RejectStepProps) {
  const [reason, setReason] = useState('')
  const hintId = useId()
  const verb = ownProposal ? 'Withdraw' : 'Reject'

  return (
    <form aria-label={verb} action={() => onReject(reason.trim())} className="flex flex-col gap-4">
      <Field
        label={ownProposal ? 'Why are you withdrawing it?' : 'Why are you rejecting this?'}
        hint={{ id: hintId, text: 'Required. The case moves to Escalated, so someone can choose a different fix.' }}
      >
        <TextArea
          value={reason}
          onValueChange={setReason}
          rows={REASON_ROWS}
          maxLength={MAX_REVIEW_NOTE_LENGTH}
          disabled={busy}
          // The question replaces the buttons the reader just used, so their focus moves to it.
          // eslint-disable-next-line jsx-a11y/no-autofocus -- focus follows the step the reader chose
          autoFocus
        />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Button type="button" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="danger"
          className="col-span-2"
          disabled={busy || reason.trim() === ''}
          aria-describedby={hintId}
        >
          {verb}
        </Button>
      </div>
    </form>
  )
}
