import { NotFoundError } from '../../errors'
import { evaluateProposal } from '../../gateway/policy'
import { storedPolicyActor } from '../../gateway/proposalAuthors'
import { withRealValues, RealValuesType } from '../../gateway/proposalDetokenization'
import { CaseRoute } from '../../../contract/cases/caseRoute'
import { CaseStatus } from '../../../contract/cases/caseStatus'
import { ProposalStatus } from '../../../contract/gateway/proposalStatus'
import { canSeeRoute, hiddenRouteFor } from './caseVisibility'
import { toCaseSummary } from './caseSummary'
import { ProposalOutcomeType } from '../../gateway/proposalOutcomes'
import { PolicyDecisionType } from '../../../contract/gateway/policyDecision'

import type { CaseRecord } from '../../cases/caseRecord'
import type { CaseListFilter, CaseStore } from '../../cases/caseStore'
import type { AuditSnapshot, ProposalSnapshot } from '../../gateway/caseViewSnapshots'
import type { CaseViewReader } from '../../gateway/caseViewReader'
import type { ProposalReviewer } from '../../gateway/proposalReviewer'
import type { LedgerEntry } from '../../ledger/ledgerTypes'
import type { LedgerReader } from '../../ledger/ledgerReader'
import type { CaseDetail, LedgerPreview, ProposalView } from '../../../contract/api/caseDetailApi'
import type { CaseListQuery, CaseListResponse } from '../../../contract/api/caseListApi'
import type { CaseId } from '../../../contract/ids/entityIds'
import type { Session } from '../../../contract/auth/sessionApi'

/** Reads the case queue and the case detail. */
export interface CaseReader {
  /** The cases that match the query. `ops` does not get compliance cases, only how many there are. */
  list(query: CaseListQuery, session: Session): Promise<CaseListResponse>
  /**
   * One case with its evidence (real values), proposal, dry run and audit trail.
   * @throws NotFoundError when the case does not exist or the reader's role may not see it
   */
  detail(caseId: CaseId, session: Session): Promise<CaseDetail>
}

/** What the case query service is built from. */
export interface CaseQueryDependencies {
  readonly cases: CaseStore
  readonly views: CaseViewReader
  readonly reviewer: ProposalReviewer
  readonly accounts: LedgerReader
}

/** The policy outcome of a proposal, for the approvals count and the dry run. */
type PolicyView = LedgerPreview['policy']

/** `CaseReader` over the case tables and the gateway's dry run. */
export class CaseQueryService implements CaseReader {
  constructor(private readonly _deps: CaseQueryDependencies) {}

  public async list(query: CaseListQuery, session: Session): Promise<CaseListResponse> {
    const excludeRoute = hiddenRouteFor(session.role)

    const [records, hiddenComplianceCount] = await Promise.all([
      this._deps.cases.listCases(toListFilter(query, excludeRoute)),
      excludeRoute === undefined ? Promise.resolve(0) : this._deps.cases.countByRoute(CaseRoute.Compliance),
    ])

    return { cases: records.map(toCaseSummary), hiddenComplianceCount }
  }

  public async detail(caseId: CaseId, session: Session): Promise<CaseDetail> {
    const record = await this._deps.cases.findCase(caseId)

    if (record === undefined || !canSeeRoute(session.role, record.route)) {
      throw new NotFoundError(`Case not found: ${caseId}`)
    }

    const [snapshot, audit] = await Promise.all([
      this._deps.views.findLatestProposal(caseId),
      this._deps.views.listCaseAudit(caseId),
    ])

    const view = snapshot === undefined ? undefined : toProposalView(record, snapshot)

    return {
      summary: toCaseSummary(record),
      evidence: record.evidence,
      proposal: view?.proposal ?? null,
      ledgerPreview: snapshot === undefined || view === undefined ? null : await this._preview(record, snapshot, view),
      auditTrail: audit.map(toTrailEntry),
    }
  }

  /** The dry run exists while a proposal waits for approval. */
  private async _preview(
    record: CaseRecord,
    snapshot: ProposalSnapshot,
    view: ViewedProposal,
  ): Promise<LedgerPreview | null> {
    if (snapshot.status !== ProposalStatus.Open || record.status !== CaseStatus.NeedsReview) return null
    const preview = await this._deps.reviewer.peek(snapshot.id)

    if (preview.type === ProposalOutcomeType.ProposalInvalidated) {
      return { entries: [], policy: { type: PolicyDecisionType.PolicyBlocked, reason: preview.reason } }
    }

    return { entries: await this._namedEntries(preview.entries), policy: view.policy }
  }

  private async _namedEntries(entries: readonly LedgerEntry[]): Promise<LedgerPreview['entries']> {
    const names = new Map((await this._deps.accounts.listAccounts()).map((account) => [account.id, account.name]))

    return entries.map((entry) => ({
      accountName: names.get(entry.accountId) ?? entry.accountId,
      amount: entry.amount,
      currency: entry.currency,
    }))
  }
}

/** The proposal as shown, and whether the policy still allows it. */
interface ViewedProposal {
  readonly proposal: ProposalView
  readonly policy: PolicyView
}

function toListFilter(query: CaseListQuery, excludeRoute: CaseRoute | undefined): CaseListFilter {
  return {
    ...(query.status === undefined ? {} : { status: query.status }),
    ...(query.rail === undefined ? {} : { rail: query.rail }),
    ...(query.route === undefined ? {} : { route: query.route }),
    ...(excludeRoute === undefined ? {} : { excludeRoute }),
  }
}

/** Shows an agent proposal with real values, so the reviewer sees what would be sent. */
function toProposalView(record: CaseRecord, snapshot: ProposalSnapshot): ViewedProposal {
  const real = withRealValues(snapshot.proposal, snapshot.source, record.evidence)
  const policy = policyOf(record, snapshot, real)

  return {
    policy,
    proposal: {
      id: snapshot.id,
      caseId: snapshot.caseId,
      source: snapshot.source,
      status: snapshot.status,
      author: snapshot.author,
      model: snapshot.model,
      promptVersion: snapshot.promptVersion,
      createdAt: snapshot.createdAt.toISOString(),
      proposal: real.type === RealValuesType.ProposalWithRealValues ? real.proposal : snapshot.proposal,
      approvals: snapshot.approvals.map((approval) => ({ ...approval, at: approval.at.toISOString() })),
      approvalsRequired: policy.type === PolicyDecisionType.PolicyAllowed ? policy.approvalsRequired : 0,
    },
  }
}

function policyOf(record: CaseRecord, snapshot: ProposalSnapshot, real: ReturnType<typeof withRealValues>): PolicyView {
  if (real.type === RealValuesType.DetokenizeFailure)
    return { type: PolicyDecisionType.PolicyBlocked, reason: real.reason }

  const decision = evaluateProposal({
    proposal: real.proposal,
    evidence: record.evidence,
    proposer: storedPolicyActor({ source: snapshot.source, name: snapshot.author }, record.route),
  })

  return decision.type === PolicyDecisionType.PolicyAllowed
    ? { type: PolicyDecisionType.PolicyAllowed, approvalsRequired: decision.approvalsRequired }
    : { type: PolicyDecisionType.PolicyBlocked, reason: decision.reason }
}

function toTrailEntry(entry: AuditSnapshot): CaseDetail['auditTrail'][number] {
  const action = entry.action === null ? '' : ` ${entry.action}`

  return {
    at: entry.at.toISOString(),
    description: `${entry.actor}: ${entry.event}${action} (${entry.decision}): ${entry.reason}`,
  }
}
