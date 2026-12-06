'use client'

import { useId, useState } from 'react'

import { MAX_REVIEW_NOTE_LENGTH } from '../../../../../../contract/api/caseActionApi.types'
import { Button } from '../../../../../components/ui/Button'
import { Field } from '../../../../../components/ui/Field'
import { TextArea } from '../../../../../components/ui/form-controls/TextArea'

/** Props of `RejectStep`. */
interface RejectStepProps {
  readonly ownProposal: boolean
  readonly busy: boolean
  readonly onReject: (reason: string) => void
  readonly onCancel: () => void
}

/** Visible lines of the required reason. */
const REASON_ROWS = 3

/** The words of the step: rejecting someone else's proposal, or withdrawing the reader's own. */
export const REJECT_WORDS = {
  reject: { verb: 'Reject', question: 'Why are you rejecting this?' },
  withdraw: { verb: 'Withdraw', question: 'Why are you withdrawing it?' },
} as const

const REASON_HINT = 'Required. The case moves to Escalated, so someone can choose a different fix.'
const CANCEL = 'Cancel'

/** The second step of rejecting: why (required), then Cancel or the final Reject. */
export function RejectStep({ ownProposal, busy, onReject, onCancel }: RejectStepProps) {
  const [reason, setReason] = useState('')
  const hintId = useId()
  const words = ownProposal ? REJECT_WORDS.withdraw : REJECT_WORDS.reject
  const hint = { id: hintId, text: REASON_HINT }
  const trimmed = reason.trim()
  const canReject = !busy && trimmed !== ''

  const submit = (): void => {
    onReject(trimmed)
  }

  return (
    <form aria-label={words.verb} action={submit} className="flex flex-col gap-4">
      <Field label={words.question} hint={hint}>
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
          {CANCEL}
        </Button>
        <Button type="submit" variant="danger" className="col-span-2" disabled={!canReject} aria-describedby={hintId}>
          {words.verb}
        </Button>
      </div>
    </form>
  )
}
