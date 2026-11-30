import { hiddenRouteFor } from './caseVisibility'

import type { CaseViewRepository } from '../../gateway/caseViewRepository'
import type { AuditQuery, AuditResponse } from '../../../contract/api/auditApi'
import type { Session } from '../../../contract/auth/sessionApi'

/** Reads the audit log page. */
export interface AuditViews {
  /** The newest rows that match the query. `ops` does not get the rows of compliance cases. */
  list(query: AuditQuery, session: Session): Promise<AuditResponse>
}

/** `AuditViews` over the case view repository. */
export class AuditViewService implements AuditViews {
  constructor(private readonly _views: Pick<CaseViewRepository, 'listAudit'>) {}

  public async list(query: AuditQuery, session: Session): Promise<AuditResponse> {
    const excludeRoute = hiddenRouteFor(session.role)

    const rows = await this._views.listAudit({
      ...(query.decision === undefined ? {} : { decision: query.decision }),
      ...(query.action === undefined ? {} : { action: query.action }),
      ...(excludeRoute === undefined ? {} : { excludeRoute }),
    })

    return {
      rows: rows.map((row) => ({
        id: row.id,
        at: row.at.toISOString(),
        caseId: row.caseId,
        reference: row.reference,
        event: row.event,
        action: row.action,
        decision: row.decision,
        reason: row.reason,
      })),
    }
  }
}
