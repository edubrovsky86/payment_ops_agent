import { hiddenRouteFor } from '../role-access'
import { paymentReference } from '../cases/case-query.service'

import type { CaseViewReader } from '../cases/case-view.repository'
import type { AuditQuery, AuditResponse } from '../../../contract/api/audit-api.types'
import type { Session } from '../../../contract/auth/session.types'

/** Audit entries on one page: a screenful to scan, small enough to load at once. */
const AUDIT_PAGE_SIZE = 50

/** Reads the audit log page. */
export class AuditViewService {
  constructor(private readonly _views: CaseViewReader) {}

  /**
   * One page of the entries that match the query, newest first, with how many match in all. Each row names who acted
   * and the payment of its case. `ops` does not get the rows of compliance cases.
   */
  public async list(query: AuditQuery, session: Session): Promise<AuditResponse> {
    const excludeRoute = hiddenRouteFor(session.role)
    const filter = {
      ...(query.decision === undefined ? {} : { decision: query.decision }),
      ...(query.action === undefined ? {} : { action: query.action }),
      ...(excludeRoute === undefined ? {} : { excludeRoute }),
    }
    const page = query.page ?? 1

    const [rows, total] = await Promise.all([
      this._views.listAudit(filter, { limit: AUDIT_PAGE_SIZE, offset: (page - 1) * AUDIT_PAGE_SIZE }),
      this._views.countAudit(filter),
    ])

    return {
      rows: rows.map((row) => ({
        id: row.id,
        at: row.at.toISOString(),
        caseId: row.caseId,
        paymentReference: row.paymentId === null ? null : paymentReference(row.paymentId),
        actor: row.actor,
        reference: row.reference,
        event: row.event,
        action: row.action,
        decision: row.decision,
        reason: row.reason,
      })),
      total,
      page,
      pageSize: AUDIT_PAGE_SIZE,
    }
  }
}
