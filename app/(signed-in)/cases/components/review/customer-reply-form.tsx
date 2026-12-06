'use client'

import { useId, useState } from 'react'

import { MAX_CUSTOMER_REPLY_LENGTH } from '../../../../../contract/api/case-action-api.types'
import { type CaseId } from '../../../../../contract/ids/entity-ids.types'
import { AlertRegion } from '../../../../components/ui/alert-region'
import { StatusRegion } from '../../../../components/ui/status-region'
import { Button } from '../../../../components/ui/button'
import { cn } from '../../../../components/ui/class-names'
import { Field } from '../../../../components/ui/field'
import { TextArea } from '../../../../components/ui/form-controls/text-area'
import { Heading } from '../../../../components/ui/heading'
import { SURFACE_CLASS } from '../../../../components/ui/panel'
import { useCustomerReply } from './use-customer-reply'
import { CaseChangeStateType } from '../case-change-state'

/** Visible lines of the reply text. */
const REPLY_ROWS = 3

/** Enter the customer's answer to the request for information. It is a simulated customer channel: the reviewer types the reply. */
export function CustomerReplyForm({ caseId }: { caseId: CaseId }) {
  const [text, setText] = useState('')
  const replyHintId = useId()
  const { state, pending, send } = useCustomerReply(caseId)
  const busy = pending || state.type === CaseChangeStateType.Decided

  return (
    <form
      aria-label="Customer reply"
      action={() => send(text.trim())}
      className={cn(SURFACE_CLASS, 'flex flex-col gap-3')}
    >
      <Heading level="section" className="text-lg font-bold">
        Customer reply
      </Heading>
      <Field
        label="Reply from the customer (simulated channel)"
        hint={{ id: replyHintId, text: 'A reply is required to send.' }}
      >
        <TextArea
          value={text}
          rows={REPLY_ROWS}
          maxLength={MAX_CUSTOMER_REPLY_LENGTH}
          disabled={busy}
          onValueChange={setText}
        />
      </Field>
      <Button
        type="submit"
        variant="primary"
        className="self-end"
        disabled={busy || text.trim() === ''}
        aria-describedby={replyHintId}
      >
        Send reply
      </Button>
      <StatusRegion>
        {state.type === CaseChangeStateType.Decided ? 'Reply recorded. The case goes back to the queue.' : ''}
      </StatusRegion>
      <AlertRegion>{state.type === CaseChangeStateType.Failed ? state.message : ''}</AlertRegion>
    </form>
  )
}
