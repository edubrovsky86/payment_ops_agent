'use client'

import { useState, type FormEvent } from 'react'

import { MAX_CUSTOMER_REPLY_LENGTH } from '../../../contract/api'
import { type CaseId } from '../../../contract/ids/entityIds'
import { Button } from '../../components/primitives/Button'
import { Field } from '../../components/primitives/Field'
import { Form } from '../../components/primitives/Form'
import { TextArea } from '../../components/primitives/FormControls'
import { Heading } from '../../components/primitives/Heading'
import { Text } from '../../components/primitives/Text'
import { useCustomerReply } from '../useCustomerReply'
import styles from './CustomerReplyForm.module.css'
import { ReviewDecisionStateType } from '../reviewDecisionState'

/** Visible lines of the reply text. */
const REPLY_ROWS = 3
/** Enter the customer's answer to the request for information. It is a simulated customer channel: the reviewer types the reply. */
export function CustomerReplyForm({ caseId }: { caseId: CaseId }) {
  const [text, setText] = useState('')
  const { state, send } = useCustomerReply(caseId)
  const busy = state.type === ReviewDecisionStateType.Submitting || state.type === ReviewDecisionStateType.Decided

  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    send(text.trim())
  }

  return (
    <Form className={styles.form} label="Customer reply" onSubmit={onSubmit}>
      <Heading level="section" className={styles.title}>
        Customer reply
      </Heading>
      <Field label="Reply from the customer (simulated channel)">
        <TextArea
          value={text}
          rows={REPLY_ROWS}
          maxLength={MAX_CUSTOMER_REPLY_LENGTH}
          disabled={busy}
          onChange={setText}
        />
      </Field>
      <Button type="submit" variant="primary" className={styles.send} disabled={busy || text.trim() === ''}>
        Send reply
      </Button>
      {state.type === ReviewDecisionStateType.Decided ? (
        <Text role="status">Reply recorded. The case goes back to the queue.</Text>
      ) : null}
      {state.type === ReviewDecisionStateType.Failed ? <Text role="alert">{state.message}</Text> : null}
    </Form>
  )
}
