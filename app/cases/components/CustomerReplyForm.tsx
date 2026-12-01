'use client'

import { useState, type FormEvent } from 'react'

import { MAX_CUSTOMER_REPLY_LENGTH } from '../../../contract/api'
import { type CaseId } from '../../../contract/ids/entityIds'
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
    <form className={styles.form} aria-label="Customer reply" onSubmit={onSubmit}>
      <h2 className={styles.title}>Customer reply</h2>
      <label className={styles.field}>
        Reply from the customer (simulated channel)
        <textarea
          value={text}
          rows={REPLY_ROWS}
          maxLength={MAX_CUSTOMER_REPLY_LENGTH}
          disabled={busy}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <button type="submit" className={styles.send} disabled={busy || text.trim() === ''}>
        Send reply
      </button>
      {state.type === ReviewDecisionStateType.Decided ? (
        <p role="status">Reply recorded. The case goes back to the queue.</p>
      ) : null}
      {state.type === ReviewDecisionStateType.Failed ? <p role="alert">{state.message}</p> : null}
    </form>
  )
}
