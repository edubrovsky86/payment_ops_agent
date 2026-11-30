import { z } from 'zod'

import { AuditLogRepository } from './auditLogRepository'
import { CaseRepository } from './caseRepository'
import { withTransaction } from '../db'
import { ConflictError, NotFoundError } from '../errors'
import { AuditDecision } from '../../contract/cases/auditDecision'
import { CaseStatus } from '../../contract/cases/caseStatus'
import { evidenceBundleSchema } from '../../contract/cases/evidenceBundle'

import type { Database } from '../db'
import type { Clock } from '../types/clock'
import type { CaseId } from '../../contract/ids/entityIds'

const REPLY_EVENT = 'customer_replied'
const REPLY_DESCRIPTION = 'Customer replied'
/** The reply is typed in by a reviewer (simulated customer channel), so the audit entry names who entered it. */
const REPLY_ACTOR_PREFIX = 'customer reply entered by'

/** A customer reply and the display name of the reviewer who typed it in. */
export interface EnteredReply {
  readonly text: string
  readonly enteredBy: string
}

/** Records the customer's answer to a `request_info`: the case runs again with the reply in its evidence. */
export class CustomerReplyRepository {
  constructor(
    private readonly _db: Database,
    private readonly _clock: Clock,
  ) {}

  /**
   * Adds the reply to the evidence and moves the case from `awaiting_info` to `new`, with an audit entry, in one
   * transaction.
   * @param caseId - the case that asked
   * @param reply - what the customer wrote and the reviewer who entered it
   * @throws NotFoundError when the case does not exist
   * @throws ConflictError when the case is not waiting for a reply
   */
  public async recordReply(caseId: CaseId, reply: EnteredReply): Promise<void> {
    await withTransaction(this._db, async (trx) => {
      const row = await trx.selectFrom('cases').selectAll().where('id', '=', caseId).forUpdate().executeTakeFirst()
      if (row === undefined) throw new NotFoundError(`Case not found: ${caseId}`)

      if (row.status !== CaseStatus.AwaitingInfo)
        throw new ConflictError(`A ${row.status} case is not waiting for a reply`)

      const at = this._clock.now().toISOString()
      const evidence = evidenceBundleSchema.parse(row.evidence)

      const updated = {
        ...evidence,
        customerMessages: [...evidence.customerMessages, { receivedAt: at, text: reply.text }],
        caseHistory: [...evidence.caseHistory, { at, description: REPLY_DESCRIPTION }],
      }

      await trx
        .updateTable('cases')
        .set({ evidence: z.encode(evidenceBundleSchema, updated) })
        .where('id', '=', caseId)
        .execute()

      await new CaseRepository(trx).transition({ caseId, from: CaseStatus.AwaitingInfo, to: CaseStatus.New })

      await new AuditLogRepository(trx).record({
        caseId,
        actor: `${REPLY_ACTOR_PREFIX} ${reply.enteredBy}`,
        event: REPLY_EVENT,
        decision: AuditDecision.Allowed,
        reason: REPLY_DESCRIPTION,
      })
    })
  }
}
