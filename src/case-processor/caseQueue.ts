import { withTransaction } from '../db'
import { AuditLogRepository } from '../cases/auditLogRepository'
import { CaseRepository } from '../cases/caseRepository'
import { AuditDecision } from '../types/auditDecision'
import { CaseStatus } from '../types/caseStatus'

import type { Database } from '../db'
import type { CaseClaim } from '../cases/caseRepository'
import type { ClaimedCase } from '../cases/caseRouter'

const ESCALATED_EVENT = 'case_escalated'
const ATTEMPTS_EXCEEDED_REASON = 'Attempts exceeded MAX_ATTEMPTS: the case was claimed again after every lease expired'

/** What a case processor needs from the case queue. */
export interface CaseQueue {
  /** Claims the next case that can be claimed, or `undefined` when there is none. */
  claimNext(): Promise<ClaimedCase | undefined>
  /** Escalates a claimed case without routing it, and records why. Does nothing when the lease was lost. */
  escalateExhausted(claimed: ClaimedCase): Promise<void>
}

/** The case queue in Postgres, claimed as one case processor (`claim.workerId`) with a lease of `claim.leaseMs`. */
export class PostgresCaseQueue implements CaseQueue {
  constructor(
    private readonly _db: Database,
    private readonly _claim: CaseClaim,
  ) {}

  public claimNext(): Promise<ClaimedCase | undefined> {
    return new CaseRepository(this._db).claimNext(this._claim)
  }

  public async escalateExhausted(claimed: ClaimedCase): Promise<void> {
    await withTransaction(this._db, async (trx) => {
      const applied = await new CaseRepository(trx).transition({
        caseId: claimed.caseId,
        from: CaseStatus.Processing,
        to: CaseStatus.Escalated,
        lockedBy: claimed.lockedBy,
      })
      if (!applied) return
      await new AuditLogRepository(trx).record({
        caseId: claimed.caseId,
        actor: claimed.lockedBy,
        event: ESCALATED_EVENT,
        decision: AuditDecision.Allowed,
        reason: ATTEMPTS_EXCEEDED_REASON,
      })
    })
  }
}
