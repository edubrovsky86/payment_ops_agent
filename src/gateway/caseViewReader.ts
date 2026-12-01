import type { AuditDecision } from '../../contract/cases/auditDecision'
import type { CaseRoute } from '../../contract/cases/caseRoute'
import type { FixAction } from '../../contract/cases/fixAction'
import type { CaseId } from '../../contract/ids/entityIds'
import type { AuditSnapshot, ProposalSnapshot } from './caseViewSnapshots'

/** Read-only queries the case views need. `CaseViewRepository` implements it on Postgres. */
export interface CaseViewReader {
  /** The newest proposal of the case with its decisions, whatever its status. */
  findLatestProposal(caseId: CaseId): Promise<ProposalSnapshot | undefined>

  /** The audit entries of a case, oldest first. */
  listCaseAudit(caseId: CaseId): Promise<readonly AuditSnapshot[]>

  /** The newest audit entries that match the filter. */
  listAudit(filter: AuditFilter): Promise<readonly AuditSnapshot[]>
}

/** Which audit rows a list returns. */
export interface AuditFilter {
  readonly decision?: AuditDecision
  readonly action?: FixAction
  /** Leaves out the rows of cases on this route, for readers who may not see them. */
  readonly excludeRoute?: CaseRoute
}
