import type { AuditDecision } from '../../contract/cases/auditDecision'
import type { CaseId, ProposalId } from '../../contract/ids/entityIds'
import type { FixAction } from '../../contract/cases/fixAction'

/** Writes audit entries. The gateway and the case code both use it, so it is its own interface. */
export interface AuditLogWriter {
  /**
   * Adds one entry. Entries are never changed or deleted. Bound to a transaction, the entry commits with it.
   * @param entry - the decision and why
   */
  record(entry: AuditEntry): Promise<void>
}

/** One decision, allowed or blocked, with the reason. */
export interface AuditEntry {
  readonly caseId?: CaseId
  readonly proposalId?: ProposalId
  /** Who decided: a reviewer, a case processor or `system`. */
  readonly actor: string
  /** What happened, for example `case_opened`. */
  readonly event: string
  /** The fix the decision is about, when there is one. */
  readonly action?: FixAction
  readonly decision: AuditDecision
  readonly reason: string
  /** Shown next to the decision, for example a ledger transaction id. */
  readonly reference?: string
}
