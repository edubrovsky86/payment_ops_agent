import { withTransaction } from '../db'
import { AuditLogRepository } from '../cases/auditLogRepository'
import { ESCALATED_EVENT } from '../cases/caseOpenerRepository'
import { CaseRepository } from '../cases/caseRepository'
import { AuditDecision } from '../../contract/cases/auditDecision'
import { CaseStatus } from '../../contract/cases/caseStatus'

import type { Database } from '../db'
import type { CaseClaim } from '../cases/caseStatusChange'
import type { ClaimedCase } from '../cases/caseRouter'

/** Escalates a claimed case. */
export interface CaseEscalator {
  /**
   * Moves a claimed case to `escalated` and records why, in one transaction.
   * @returns `false` when the lease was lost: nothing was written
   */
  escalate(claimed: ClaimedCase, reason: string): Promise<boolean>
}

/** What a case processor needs from the case queue. */
export interface CaseQueue extends CaseEscalator {
  /** Claims the next case that can be claimed, or `undefined` when there is none. */
  claimNext(): Promise<ClaimedCase | undefined>
  /** Ends the lease of a claimed case so it can be claimed again at once. `false` when the lease was lost. */
  release(claimed: ClaimedCase): Promise<boolean>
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
