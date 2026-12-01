'use client'

import { useState } from 'react'

import { MAX_CUSTOMER_REPLY_LENGTH } from '../../../../contract/api'
import { type CaseId } from '../../../../contract/ids/entityIds'
import { AlertRegion } from '../../../components/ui/AlertRegion'
import { Button } from '../../../components/ui/Button'
import { cn } from '../../../components/ui/classNames'
import { Field } from '../../../components/ui/Field'
import { TextArea } from '../../../components/ui/FormControls'
import { Heading } from '../../../components/ui/Heading'
import { SURFACE_CLASS } from '../../../components/ui/Panel'
import { useCustomerReply } from '../useCustomerReply'
import { ReviewDecisionStateType } from '../reviewDecisionState'

/** Visible lines of the reply text. */
const REPLY_ROWS = 3

/** Enter the customer's answer to the request for information. It is a simulated customer channel: the reviewer types the reply. */
export function CustomerReplyForm({ caseId }: { caseId: CaseId }) {
  const [text, setText] = useState('')
  const { state, pending, send } = useCustomerReply(caseId)
  const busy = pending || state.type === ReviewDecisionStateType.Decided

  return (
    <form
      aria-label="Customer reply"
      action={() => send(text.trim())}
      className={cn(SURFACE_CLASS, 'flex flex-col gap-3')}
    >
      <Heading level="section" className="text-lg font-bold">
        Customer reply
      </Heading>
      <Field label="Reply from the customer (simulated channel)">
        <TextArea
          value={text}
          rows={REPLY_ROWS}
          maxLength={MAX_CUSTOMER_REPLY_LENGTH}
          disabled={busy}
          onValueChange={setText}
        />
      </Field>
      <Button type="submit" variant="primary" className="self-end" disabled={busy || text.trim() === ''}>
        Send reply
      </Button>
      <p role="status" className="my-3.75 empty:absolute">
        {state.type === ReviewDecisionStateType.Decided ? 'Reply recorded. The case goes back to the queue.' : ''}
      </p>
      <AlertRegion className="my-3.75">
        {state.type === ReviewDecisionStateType.Failed ? state.message : ''}
      </AlertRegion>
    </form>
  )
}
