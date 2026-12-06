import { z } from 'zod'

import { AuditLogRepository } from './audit-log.repository'
import { CUSTOMER_REPLY_DESCRIPTION, withCustomerReply } from './case-draft'
import { CaseRepository } from './case.repository'
import { ConflictError, NotFoundError } from '../../contract/errors/app.errors'
import { AuditDecision, CaseStatus } from '../../contract/cases/case-enums.consts'
import { evidenceBundleSchema } from '../../contract/cases/evidence-bundle.types'

import type { Database } from '../db'
import type { Clock } from '../clock'
import type { CaseId } from '../../contract/ids/entity-ids.types'

const REPLY_EVENT = 'customer_replied'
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
    await this._db.transaction().execute(async (trx) => {
      const row = await trx.selectFrom('cases').selectAll().where('id', '=', caseId).forUpdate().executeTakeFirst()
      if (row === undefined) throw new NotFoundError(`Case not found: ${caseId}`)

      if (row.status !== CaseStatus.AwaitingInfo)
        throw new ConflictError(`A ${row.status} case is not waiting for a reply`)

      const updated = withCustomerReply(evidenceBundleSchema.parse(row.evidence), reply.text, this._clock.now())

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
        reason: CUSTOMER_REPLY_DESCRIPTION,
      })
    })
  }
}
