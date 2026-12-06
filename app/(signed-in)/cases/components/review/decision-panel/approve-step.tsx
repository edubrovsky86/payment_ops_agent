'use client'

import { useId, useState } from 'react'
import { MAX_REVIEW_NOTE_LENGTH } from '../../../../../../contract/api/case-action-api.types'
import { Button } from '../../../../../components/ui/button'
import { Field } from '../../../../../components/ui/field'
import { TextArea } from '../../../../../components/ui/form-controls/text-area'

/** Props of `ApproveStep`. */
interface ApproveStepProps {
  readonly label: string
  readonly rejectLabel: string
  readonly blockedReason: string | null
  readonly busy: boolean
  readonly onApprove: (note: string) => void
  readonly onReject: () => void
}

/** Visible lines of the optional note and of the required reason. */
export const NOTE_ROWS = 2

/** The first step: an optional note, Reject (which asks why next) and Approve. */
export function ApproveStep({ label, rejectLabel, blockedReason, busy, onApprove, onReject }: ApproveStepProps) {
  const [note, setNote] = useState('')
  const blockedId = useId()

  return (
    <form aria-label="Approve" action={() => onApprove(note.trim())} className="flex flex-col gap-4">
      <Field label="Note (optional)">
        <TextArea
          value={note}
          onValueChange={setNote}
          rows={NOTE_ROWS}
          maxLength={MAX_REVIEW_NOTE_LENGTH}
          disabled={busy}
        />
      </Field>
      {blockedReason ? (
        <p id={blockedId} className="text-sm">
          {blockedReason}
        </p>
      ) : null}
      <div className="grid grid-cols-3 gap-3">
        <Button type="button" disabled={busy} onClick={onReject}>
          {rejectLabel}
        </Button>
        <Button
          type="submit"
          variant="primary"
          className="col-span-2"
          disabled={busy || blockedReason !== null}
          aria-describedby={blockedReason ? blockedId : undefined}
        >
          {label}
        </Button>
      </div>
    </form>
  )
}
