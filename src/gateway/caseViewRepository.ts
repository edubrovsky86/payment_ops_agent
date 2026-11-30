import { z } from 'zod'

import { ApprovalDecision } from '../../contract/gateway/approvalDecision'
import { AuditDecision } from '../../contract/cases/auditDecision'
import { caseIdSchema, proposalIdSchema } from '../../contract/ids/entityIds'
import { FixAction } from '../../contract/cases/fixAction'
import { proposalSchema } from '../../contract/gateway/proposal'
import { ProposalSource } from '../../contract/gateway/proposalSource'
import { ProposalStatus } from '../../contract/gateway/proposalStatus'

import type { Database } from '../db/index'
import type { CaseRoute } from '../../contract/cases/caseRoute'
import type { CaseId } from '../../contract/ids/entityIds'
import type { AuditSnapshot, ProposalSnapshot } from './caseViewSnapshots'

/** The most audit rows one list returns, newest first. */
export const AUDIT_LIST_LIMIT = 200

const approvalDecisionSchema = z.enum(ApprovalDecision)
const auditDecisionSchema = z.enum(AuditDecision)
const fixActionSchema = z.enum(FixAction)
const proposalSourceSchema = z.enum(ProposalSource)
const proposalStatusSchema = z.enum(ProposalStatus)

/** Which audit rows a list returns. */
export interface AuditFilter {
  readonly decision?: AuditDecision
  readonly action?: FixAction
  /** Leaves out the rows of cases on this route, for readers who may not see them. */
  readonly excludeRoute?: CaseRoute
}

/** Read-only queries the case views need: the latest proposal of a case and the audit log. */
export class CaseViewRepository {
  constructor(private readonly _db: Database) {}

  /** The newest proposal of the case with its decisions, whatever its status. */
  public async findLatestProposal(caseId: CaseId): Promise<ProposalSnapshot | undefined> {
    const row = await this._db
      .selectFrom('proposals')
      .selectAll()
      .where('case_id', '=', caseId)
      .orderBy('created_at', 'desc')
      .orderBy('id')
      .limit(1)
      .executeTakeFirst()

    if (row === undefined) return undefined

    const approvals = await this._db
      .selectFrom('approvals')
      .selectAll()
      .where('proposal_id', '=', row.id)
      .orderBy('created_at')
      .orderBy('id')
      .execute()

    return {
      id: proposalIdSchema.parse(row.id),
      caseId: caseIdSchema.parse(row.case_id),
      source: proposalSourceSchema.parse(row.source),
      status: proposalStatusSchema.parse(row.status),
      author: row.author,
      model: row.model,
      promptVersion: row.prompt_version,
      createdAt: row.created_at,
      proposal: proposalSchema.parse({
        action: row.action,
        params: row.params,
        confidence: row.confidence,
        reasoning: row.reasoning,
        evidenceRefs: row.evidence_refs,
      }),
      approvals: approvals.map((approval) => ({
        reviewer: approval.reviewer,
        decision: approvalDecisionSchema.parse(approval.decision),
        note: approval.note,
        at: approval.created_at,
      })),
    }
  }

  /** The audit entries of a case, oldest first. */
  public async listCaseAudit(caseId: CaseId): Promise<readonly AuditSnapshot[]> {
    const rows = await this._db
      .selectFrom('audit_log')
      .selectAll()
      .where('case_id', '=', caseId)
      .orderBy('seq')
      .execute()
    return rows.map(toAuditSnapshot)
  }

  /** The newest audit entries that match the filter, at most `AUDIT_LIST_LIMIT`. */
  public async listAudit(filter: AuditFilter): Promise<readonly AuditSnapshot[]> {
    let query = this._db
      .selectFrom('audit_log')
      .leftJoin('cases', 'cases.id', 'audit_log.case_id')
      .selectAll('audit_log')

    if (filter.decision !== undefined) query = query.where('audit_log.decision', '=', filter.decision)

    if (filter.action !== undefined) query = query.where('audit_log.action', '=', filter.action)

    if (filter.excludeRoute !== undefined) {
      query = query.where((eb) =>
        eb.or([eb('cases.route', 'is', null), eb('cases.route', '<>', filter.excludeRoute ?? '')]),
      )
    }

    const rows = await query.orderBy('audit_log.seq', 'desc').limit(AUDIT_LIST_LIMIT).execute()

    return rows.map(toAuditSnapshot)
  }
}

function toAuditSnapshot(row: {
  id: string
  created_at: Date
  case_id: string | null
  actor: string
  event: string
  action: string | null
  decision: string
  reason: string
  reference: string | null
}): AuditSnapshot {
  return {
    id: row.id,
    at: row.created_at,
    caseId: row.case_id === null ? null : caseIdSchema.parse(row.case_id),
    actor: row.actor,
    event: row.event,
    action: row.action === null ? null : fixActionSchema.parse(row.action),
    decision: auditDecisionSchema.parse(row.decision),
    reason: row.reason,
    reference: row.reference,
  }
}
