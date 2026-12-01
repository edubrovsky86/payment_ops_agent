import { withTransaction } from '../db'
import { AuditLogRepository } from '../cases/auditLogRepository'
import { ESCALATED_EVENT } from '../cases/caseOpenerRepository'
import { CaseRepository } from '../cases/caseRepository'
import { AuditDecision, CaseStatus } from '../../contract/cases/caseEnums'

import type { Database } from '../db'
import type { CaseClaim } from '../cases/caseStore'
import type { ClaimedCase } from '../cases/caseRouter'
import type { CaseQueue } from './caseProcessor'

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
    return withTransaction(this._db, async (trx) => {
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
