import { randomUUID } from 'node:crypto'

import { AuditLogRepository } from './audit-log.repository'
import { CaseEvidenceRepository } from './case-evidence.repository'
import { CaseRepository } from './case.repository'
import { describeOpening, draftCase } from './case-draft'
import type { RouteDecider } from './case-draft'
import { UnreachableError } from '../../contract/errors/app.errors'
import { AuditDecision, CaseStatus } from '../../contract/cases/case-enums.consts'
import { caseIdSchema } from '../../contract/ids/entity-ids.types'

import type { Database } from '../db'
import type { Clock } from '../clock'
import type { PaymentId } from '../../contract/ids/entity-ids.types'
import type { CaseOpener, OpenedCase } from '../payments'

/** Actor and event of the audit entry written when a case is opened. */
const OPEN_ACTOR = 'system'
const OPEN_EVENT = 'case_opened'
/** A case that screening or the reason code sends to compliance is created `escalated`. */
export const ESCALATED_EVENT = 'case_escalated'
const ESCALATED_REASON = 'Compliance route: no proposal is made, a compliance reviewer decides'

/** Another caller inserted the case first: returns theirs. */
async function existingCase(cases: CaseRepository, paymentId: PaymentId): Promise<OpenedCase> {
  const existing = await cases.findByPaymentId(paymentId)
  if (existing === undefined) throw new UnreachableError(`Case of payment ${paymentId} vanished after a conflict`)

  return { caseId: existing.id, created: false }
}

/**
 * Opens cases in Postgres. The evidence bundle is built from the payments tables, screening and the reason code
 * pick the route, and the case and its audit entry are written in one transaction. The unique `payment_id`
 * makes it idempotent, also when several callers open the same payment at once.
 */
export class CaseOpenerRepository implements CaseOpener {
  constructor(
    private readonly _db: Database,
    private readonly _clock: Clock,
    private readonly _decideRoute: RouteDecider,
  ) {}

  public async openCase(paymentId: PaymentId): Promise<OpenedCase> {
    const existing = await new CaseRepository(this._db).findByPaymentId(paymentId)
    if (existing !== undefined) return { caseId: existing.id, created: false }

    const caseId = caseIdSchema.parse(randomUUID())
    const source = await new CaseEvidenceRepository(this._db).load(paymentId, caseId)
    const draft = draftCase(source, this._clock.now(), this._decideRoute)

    return this._db.transaction().execute(async (trx) => {
      const cases = new CaseRepository(trx)
      const insertedId = await cases.insert(paymentId, draft)
      if (insertedId === undefined) return existingCase(cases, paymentId)

      const audit = new AuditLogRepository(trx)

      await audit.record({
        caseId: insertedId,
        actor: OPEN_ACTOR,
        event: OPEN_EVENT,
        decision: AuditDecision.Allowed,
        reason: describeOpening(draft.evidence.route),
      })

      if (draft.status === CaseStatus.Escalated) {
        await audit.record({
          caseId: insertedId,
          actor: OPEN_ACTOR,
          event: ESCALATED_EVENT,
          decision: AuditDecision.Allowed,
          reason: ESCALATED_REASON,
        })
      }

      return { caseId: insertedId, created: true }
    })
  }
}
