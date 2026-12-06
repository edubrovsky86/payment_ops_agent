'use client'

import { useId, useState } from 'react'

import { MAX_CUSTOMER_REPLY_LENGTH } from '../../../../../contract/api/caseActionApi.types'
import { type CaseId } from '../../../../../contract/ids/entityIds.types'
import { AlertRegion } from '../../../../components/ui/AlertRegion'
import { StatusRegion } from '../../../../components/ui/StatusRegion'
import { Button } from '../../../../components/ui/Button'
import { cn } from '../../../../components/ui/classNames'
import { Field } from '../../../../components/ui/Field'
import { TextArea } from '../../../../components/ui/form-controls/TextArea'
import { Heading } from '../../../../components/ui/Heading'
import { SURFACE_CLASS } from '../../../../components/ui/Panel'
import { useCustomerReply } from './useCustomerReply'
import { CaseChangeStateType } from '../caseChangeState'

/** Visible lines of the reply text. */
const REPLY_ROWS = 3

/** The form's name and heading, its field, the button and what the status says once sent. */
const TITLE = 'Customer reply'
const REPLY_LABEL = 'Reply from the customer (simulated channel)'
const REPLY_HINT = 'A reply is required to send.'
const SEND_LABEL = 'Send reply'
const RECORDED = 'Reply recorded. The case goes back to the queue.'

/** Enter the customer's answer to the request for information. It is a simulated customer channel: the reviewer types the reply. */
export function CustomerReplyForm({ caseId }: { caseId: CaseId }) {
  const [text, setText] = useState('')
  const replyHintId = useId()
  const { state, pending, send } = useCustomerReply(caseId)
  const busy = pending || state.type === CaseChangeStateType.Decided
  const trimmed = text.trim()
  const canSend = !busy && trimmed !== ''
  const hint = { id: replyHintId, text: REPLY_HINT }
  const status = state.type === CaseChangeStateType.Decided ? RECORDED : ''
  const alert = state.type === CaseChangeStateType.Failed ? state.message : ''

  const submit = (): void => {
    send(trimmed)
  }

  return (
    <form aria-label={TITLE} action={submit} className={cn(SURFACE_CLASS, 'flex flex-col gap-3')}>
      <Heading level="section" className="text-lg font-bold">
        {TITLE}
      </Heading>
      <Field label={REPLY_LABEL} hint={hint}>
        <TextArea
          value={text}
          rows={REPLY_ROWS}
          maxLength={MAX_CUSTOMER_REPLY_LENGTH}
          disabled={busy}
          onValueChange={setText}
        />
      </Field>
      <Button type="submit" variant="primary" className="self-end" disabled={!canSend} aria-describedby={replyHintId}>
        {SEND_LABEL}
      </Button>
      <StatusRegion>{status}</StatusRegion>
      <AlertRegion>{alert}</AlertRegion>
    </form>
  )
}
