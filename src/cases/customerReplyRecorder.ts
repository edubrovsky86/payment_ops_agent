import type { CaseId } from '../../contract/ids/entityIds'

/** A customer reply and the display name of the reviewer who typed it in. */
export interface EnteredReply {
  readonly text: string
  readonly enteredBy: string
}

/** Records the customer's answer to a `request_info`. `CustomerReplyRepository` implements it on Postgres. */
export interface CustomerReplyRecorder {
  /**
   * Adds the reply to the case's evidence and moves the case from `awaiting_info` to `new`.
   * @throws NotFoundError when the case does not exist
   * @throws ConflictError when the case is not waiting for a reply
   */
  recordReply(caseId: CaseId, reply: EnteredReply): Promise<void>
}
