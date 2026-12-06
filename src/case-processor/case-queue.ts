import { AuditLogRepository } from '../cases'
import { ESCALATED_EVENT } from '../cases'
import { CaseRepository } from '../cases'
import { AuditDecision, CaseStatus } from '../../contract/cases/case-enums.consts'

import type { Database } from '../db'
import type { CaseClaim } from '../cases'
import type { ClaimedCase } from '../cases'
import type { CaseQueue } from './case-processor'

/** The case queue in Postgres, claimed as one case processor (`claim.workerId`) with a lease of `claim.leaseMs`. */
export class PostgresCaseQueue implements CaseQueue {
  constructor(
    private readonly _db: Database,
    private readonly _claim: CaseClaim,
  ) {}

  public claimNext(): Promise<ClaimedCase | undefined> {
    return new CaseRepository(this._db).claimNext(this._claim)
  }

  public release(claimed: ClaimedCase): Promise<boolean> {
    return new CaseRepository(this._db).releaseCase(claimed)
  }

  public escalate(claimed: ClaimedCase, reason: string): Promise<boolean> {
    return this._db.transaction().execute(async (trx) => {
      const applied = await new CaseRepository(trx).transition({
        caseId: claimed.caseId,
        from: CaseStatus.Processing,
        to: CaseStatus.Escalated,
        lockedBy: claimed.lockedBy,
      })

      if (!applied) return false

      await new AuditLogRepository(trx).record({
        caseId: claimed.caseId,
        actor: claimed.lockedBy,
        event: ESCALATED_EVENT,
        decision: AuditDecision.Allowed,
        reason,
      })

      return true
    })
  }
}
