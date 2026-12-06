import { z } from 'zod'

import {
  ApprovalDecision,
  proposalSchema,
  ProposalSource,
  ProposalStatus,
} from '../../../contract/gateway/proposal.types'
import { AuditDecision, FixAction } from '../../../contract/cases/case-enums.consts'
import { caseIdSchema, paymentIdSchema, proposalIdSchema } from '../../../contract/ids/entity-ids.types'

import type { Expression, ExpressionBuilder, SqlBool } from 'kysely'
import type { Database } from '../../db'
import type { DB } from '../../db'
import type { Proposal } from '../../../contract/gateway/proposal.types'
import type { CaseRoute } from '../../../contract/cases/case-enums.consts'
import type { CaseId, PaymentId, ProposalId } from '../../../contract/ids/entity-ids.types'

/**
 * Read-only queries the case views need. `CaseViewRepository` implements it on Postgres; the case and audit services
 * are unit-tested against `MockCaseViewReader`.
 */
export interface CaseViewReader {
  /** The newest proposal of the case with its decisions, whatever its status. */
  findLatestProposal(caseId: CaseId): Promise<ProposalSnapshot | undefined>

  /** The audit entries of a case, oldest first. */
  listCaseAudit(caseId: CaseId): Promise<readonly AuditSnapshot[]>

  /** One page of the audit entries that match the filter, newest first. */
  listAudit(filter: AuditFilter, window: AuditWindow): Promise<readonly AuditSnapshot[]>

  /** How many audit entries match the filter. */
  countAudit(filter: AuditFilter): Promise<number>
}

/** Which page of the audit log: newest first. */
export interface AuditWindow {
  readonly limit: number
  readonly offset: number
}

/** Which audit rows a list returns. */
export interface AuditFilter {
  readonly decision?: AuditDecision
  readonly action?: FixAction
  /** Leaves out the rows of cases on this route, for readers who may not see them. */
  readonly excludeRoute?: CaseRoute
}

/** A stored proposal with its decisions. Parameters of an agent proposal hold tokens. */
export interface ProposalSnapshot {
  readonly id: ProposalId
  readonly caseId: CaseId
  readonly source: ProposalSource
  readonly status: ProposalStatus
  /** A rule name, `agent` or the reviewer's display name. */
  readonly author: string
  readonly model: string | null
  readonly promptVersion: string | null
  readonly createdAt: Date
  readonly proposal: Proposal
  readonly approvals: readonly ApprovalSnapshot[]
}

/** A reviewer's decision on a proposal. */
export interface ApprovalSnapshot {
  readonly reviewer: string
  readonly decision: ApprovalDecision
  readonly note: string | null
  readonly at: Date
}

/** One audit log row. */
export interface AuditSnapshot {
  readonly id: string
  readonly at: Date
  readonly caseId: CaseId | null
  readonly actor: string
  readonly event: string
  readonly action: FixAction | null
  readonly decision: AuditDecision
  readonly reason: string
  readonly reference: string | null
  /** The payment of the entry's case, or null for an entry without a case. */
  readonly paymentId: PaymentId | null
}

const approvalDecisionSchema = z.enum(ApprovalDecision)
const auditDecisionSchema = z.enum(AuditDecision)
const fixActionSchema = z.enum(FixAction)
const proposalSourceSchema = z.enum(ProposalSource)
const proposalStatusSchema = z.enum(ProposalStatus)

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
  payment_id: string | null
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
    paymentId: row.payment_id === null ? null : paymentIdSchema.parse(row.payment_id),
  }
}

/** The conditions of an audit filter, over audit entries left-joined with their cases. */
function auditConditions(eb: ExpressionBuilder<DB, 'audit_log' | 'cases'>, filter: AuditFilter): Expression<SqlBool>[] {
  const conditions: Expression<SqlBool>[] = []

  if (filter.decision !== undefined) conditions.push(eb('audit_log.decision', '=', filter.decision))
  if (filter.action !== undefined) conditions.push(eb('audit_log.action', '=', filter.action))
  if (filter.excludeRoute !== undefined) {
    // Entries without a case (none today) stay visible; a hidden route's entries don't.
    conditions.push(eb.or([eb('cases.route', 'is', null), eb('cases.route', '<>', filter.excludeRoute)]))
  }

  return conditions
}

/** Read-only queries the case views need: the latest proposal of a case and the audit log. */
export class CaseViewRepository implements CaseViewReader {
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
      .leftJoin('cases', 'cases.id', 'audit_log.case_id')
      .selectAll('audit_log')
      .select('cases.payment_id')
      .where('audit_log.case_id', '=', caseId)
      .orderBy('audit_log.seq')
      .execute()
    return rows.map(toAuditSnapshot)
  }

  /** One page of the audit entries that match the filter, newest first, with the payment of each entry's case. */
  public async listAudit(filter: AuditFilter, window: AuditWindow): Promise<readonly AuditSnapshot[]> {
    const rows = await this._db
      .selectFrom('audit_log')
      .leftJoin('cases', 'cases.id', 'audit_log.case_id')
      .selectAll('audit_log')
      .select('cases.payment_id')
      .where((eb) => eb.and(auditConditions(eb, filter)))
      .orderBy('audit_log.seq', 'desc')
      .limit(window.limit)
      .offset(window.offset)
      .execute()

    return rows.map(toAuditSnapshot)
  }

  /** How many audit entries match the filter. */
  public async countAudit(filter: AuditFilter): Promise<number> {
    const row = await this._db
      .selectFrom('audit_log')
      .leftJoin('cases', 'cases.id', 'audit_log.case_id')
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .where((eb) => eb.and(auditConditions(eb, filter)))
      .executeTakeFirstOrThrow()

    return Number(row.total)
  }
}
