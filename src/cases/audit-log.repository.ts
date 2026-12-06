import { randomUUID } from 'node:crypto'

import { z } from 'zod'

import { AuditDecision, FixAction } from '../../contract/cases/case-enums.consts'
import { proposalIdSchema } from '../../contract/ids/entity-ids.types'

import type { Database } from '../db'
import type { CaseId, ProposalId } from '../../contract/ids/entity-ids.types'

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

const auditDecisionSchema = z.enum(AuditDecision)
const fixActionSchema = z.enum(FixAction)

/**
 * The audit log in Postgres. Built on a transaction (`new AuditLogRepository(trx)`) it joins that transaction.
 * Entries are never changed or deleted.
 */
export class AuditLogRepository {
  constructor(private readonly _db: Database) {}

  /**
   * Adds one entry. Bound to a transaction, the entry commits with it.
   * @param entry - the decision and why
   */
  public async record(entry: AuditEntry): Promise<void> {
    await this._db
      .insertInto('audit_log')
      .values({
        id: randomUUID(),
        case_id: entry.caseId ?? null,
        proposal_id: entry.proposalId ?? null,
        actor: entry.actor,
        event: entry.event,
        action: entry.action ?? null,
        decision: entry.decision,
        reason: entry.reason,
        reference: entry.reference ?? null,
      })
      .execute()
  }

  /** The entries of a case, oldest first. */
  public async listForCase(caseId: CaseId): Promise<readonly AuditEntry[]> {
    const rows = await this._db
      .selectFrom('audit_log')
      .selectAll()
      .where('case_id', '=', caseId)
      .orderBy('seq')
      .execute()
    return rows.map((row) => ({
      caseId,
      actor: row.actor,
      event: row.event,
      decision: auditDecisionSchema.parse(row.decision),
      reason: row.reason,
      ...(row.action === null ? {} : { action: fixActionSchema.parse(row.action) }),
      ...(row.proposal_id === null ? {} : { proposalId: proposalIdSchema.parse(row.proposal_id) }),
      ...(row.reference === null ? {} : { reference: row.reference }),
    }))
  }
}
