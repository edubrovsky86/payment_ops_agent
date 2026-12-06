'use client'

import { useId, useState } from 'react'

import { MAX_REVIEW_NOTE_LENGTH } from '../../../../../../contract/api/caseActionApi.types'
import { Button } from '../../../../../components/ui/Button'
import { Field } from '../../../../../components/ui/Field'
import { TextArea } from '../../../../../components/ui/form-controls/TextArea'

/** Props of `ApproveStep`. */
interface ApproveStepProps {
  readonly label: string
  readonly rejectLabel: string
  readonly blockedReason: string | null
  readonly busy: boolean
  readonly onApprove: (note: string) => void
  readonly onReject: () => void
}

/** Visible lines of the optional note. */
const NOTE_ROWS = 2

const FORM_LABEL = 'Approve'
const NOTE_LABEL = 'Note (optional)'

/** The first step: an optional note, Reject (which asks why next) and Approve. */
export function ApproveStep({ label, rejectLabel, blockedReason, busy, onApprove, onReject }: ApproveStepProps) {
  const [note, setNote] = useState('')
  const blockedId = useId()
  const describedBy = blockedReason ? blockedId : undefined
  const canApprove = !busy && blockedReason === null

  const submit = (): void => {
    onApprove(note.trim())
  }

  const blockedNote = blockedReason ? (
    <p id={blockedId} className="text-sm">
      {blockedReason}
    </p>
  ) : null

  return (
    <form aria-label={FORM_LABEL} action={submit} className="flex flex-col gap-4">
      <Field label={NOTE_LABEL}>
        <TextArea
          value={note}
          onValueChange={setNote}
          rows={NOTE_ROWS}
          maxLength={MAX_REVIEW_NOTE_LENGTH}
          disabled={busy}
        />
      </Field>
      {blockedNote}
      <div className="grid grid-cols-3 gap-3">
        <Button type="button" disabled={busy} onClick={onReject}>
          {rejectLabel}
        </Button>
        <Button
          type="submit"
          variant="primary"
          className="col-span-2"
          disabled={!canApprove}
          aria-describedby={describedBy}
        >
          {label}
        </Button>
      </div>
    </form>
  )
}
