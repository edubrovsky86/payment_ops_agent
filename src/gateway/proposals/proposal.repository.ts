import { randomUUID } from 'node:crypto'
import { sql } from 'kysely'
import { z } from 'zod'

import {
  ApprovalDecision,
  ProposalSource,
  ProposalStatus,
  proposalSchema,
} from '../../../contract/gateway/proposal.types'
import { CaseStatus } from '../../../contract/cases/case.enums'
import { caseIdSchema, proposalIdSchema } from '../../../contract/ids/entityIds.types'
import { authorNameOf, sourceOf, ProposalAuthorType } from './proposalAuthors'

import type { Selectable } from 'kysely'
import type { Database, Proposals } from '../../db'
import type { CaseId, ProposalId } from '../../../contract/ids/entityIds.types'
import type { Proposal } from '../../../contract/gateway/proposal.types'
import type { ProposalAuthor, StoredAuthor } from './proposalAuthors'
import type { ReviewerDecision } from '../shared/approvalPolicy'

/** A proposal as stored. Parameters of an agent proposal hold tokens, not real values. */
export interface StoredProposal {
  readonly id: ProposalId
  readonly caseId: CaseId
  readonly status: ProposalStatus
  readonly author: StoredAuthor
  readonly proposal: Proposal
}

/** A reviewer's decision on a proposal. */
export interface NewApproval {
  readonly proposalId: ProposalId
  readonly reviewer: string
  readonly decision: ApprovalDecision
  readonly note?: string
}

const proposalSourceSchema = z.enum(ProposalSource)
const proposalStatusSchema = z.enum(ProposalStatus)
const approvalDecisionSchema = z.enum(ApprovalDecision)

function toStored(row: Selectable<Proposals>): StoredProposal {
  return {
    id: proposalIdSchema.parse(row.id),
    caseId: caseIdSchema.parse(row.case_id),
    status: proposalStatusSchema.parse(row.status),
    author: { source: proposalSourceSchema.parse(row.source), name: row.author },
    proposal: proposalSchema.parse({
      action: row.action,
      params: row.params,
      confidence: row.confidence,
      reasoning: row.reasoning,
      evidenceRefs: row.evidence_refs,
    }),
  }
}

/** Proposals and approvals in Postgres. Built on a transaction (`new ProposalRepository(trx)`) it joins it. */
export class ProposalRepository {
  constructor(private readonly _db: Database) {}

  /** Locks the case row until the transaction ends, so decisions on one case run one at a time. */
  public async lockCase(caseId: CaseId): Promise<void> {
    await this._db.selectFrom('cases').select('id').where('id', '=', caseId).forUpdate().execute()
  }

  /** Whether the case is `processing`, held by `lockedBy`, and the lease has not expired by the database clock. */
  public async holdsLease(caseId: CaseId, lockedBy: string): Promise<boolean> {
    const row = await this._db
      .selectFrom('cases')
      .select('id')
      .where('id', '=', caseId)
      .where('status', '=', CaseStatus.Processing)
      .where('locked_by', '=', lockedBy)
      .where('lock_expires_at', '>', sql<Date>`now()`)
      .executeTakeFirst()

    return row !== undefined
  }

  /** Stores a new open proposal. The case must not have another open one. */
  public async insertOpen(caseId: CaseId, proposal: Proposal, author: ProposalAuthor): Promise<ProposalId> {
    const id = proposalIdSchema.parse(randomUUID())

    await this._db
      .insertInto('proposals')
      .values({
        id,
        case_id: caseId,
        source: sourceOf(author),
        status: ProposalStatus.Open,
        action: proposal.action,
        params: proposal.params,
        confidence: proposal.confidence,
        reasoning: proposal.reasoning,
        evidence_refs: JSON.stringify(proposal.evidenceRefs),
        author: authorNameOf(author),
        model: author.type === ProposalAuthorType.AgentAuthor ? author.model : null,
        prompt_version: author.type === ProposalAuthorType.AgentAuthor ? author.promptVersion : null,
      })
      .execute()

    return id
  }

  /** The id of the case's open proposal, if it has one. */
  public async openProposalId(caseId: CaseId): Promise<ProposalId | undefined> {
    const row = await this._db
      .selectFrom('proposals')
      .select('id')
      .where('case_id', '=', caseId)
      .where('status', '=', ProposalStatus.Open)
      .executeTakeFirst()

    return row === undefined ? undefined : proposalIdSchema.parse(row.id)
  }

  /** Marks the open proposal of a case, if there is one, as superseded. */
  public async supersedeOpen(caseId: CaseId): Promise<void> {
    await this._db
      .updateTable('proposals')
      .set({ status: ProposalStatus.Superseded })
      .where('case_id', '=', caseId)
      .where('status', '=', ProposalStatus.Open)
      .execute()
  }

  /** The proposal with this id, if there is one. */
  public async find(proposalId: ProposalId): Promise<StoredProposal | undefined> {
    const row = await this._db.selectFrom('proposals').selectAll().where('id', '=', proposalId).executeTakeFirst()
    return row === undefined ? undefined : toStored(row)
  }

  /**
   * Changes a proposal's status when it is still in `from`.
   * @returns whether the change applied
   */
  public async setStatus(proposalId: ProposalId, from: ProposalStatus, to: ProposalStatus): Promise<boolean> {
    const result = await this._db
      .updateTable('proposals')
      .set({ status: to })
      .where('id', '=', proposalId)
      .where('status', '=', from)
      .executeTakeFirst()

    return result.numUpdatedRows > 0n
  }

  /**
   * Records a decision. The caller first checks `listDecisions` under the case lock, which also catches a respelled name.
   * @returns whether it was recorded; `false` means a decision under this exact name is already stored
   */
  public async recordApproval(approval: NewApproval): Promise<boolean> {
    const row = await this._db
      .insertInto('approvals')
      .values({
        id: randomUUID(),
        proposal_id: approval.proposalId,
        reviewer: approval.reviewer,
        decision: approval.decision,
        note: approval.note ?? null,
      })
      .onConflict((oc) => oc.columns(['proposal_id', 'reviewer']).doNothing())
      .returning('id')
      .executeTakeFirst()

    return row !== undefined
  }

  /** Every decision recorded on the proposal. */
  public async listDecisions(proposalId: ProposalId): Promise<readonly ReviewerDecision[]> {
    const rows = await this._db
      .selectFrom('approvals')
      .select(['reviewer', 'decision'])
      .where('proposal_id', '=', proposalId)
      .execute()

    return rows.map((row) => ({ reviewer: row.reviewer, decision: approvalDecisionSchema.parse(row.decision) }))
  }

  /** How many reviewers approved the proposal. */
  public async countApprovals(proposalId: ProposalId): Promise<number> {
    const row = await this._db
      .selectFrom('approvals')
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .where('proposal_id', '=', proposalId)
      .where('decision', '=', ApprovalDecision.Approve)
      .executeTakeFirstOrThrow()

    return Number(row.total)
  }
}
