import { NotFoundError } from '../../../contract/errors/appErrors'
import { ESCALATED_EVENT } from '../../cases/caseOpenerRepository'
import { GatewayEvent } from '../../gateway/proposalOutcomes'
import { INVALIDATION_ACTOR } from '../../gateway/proposalAuthors'
import { screenPayment } from '../../screening/screenPayment'
import { ScreeningResultType } from '../../screening/screenPayment'
import { evaluateProposal, reviewerActions } from '../../gateway/policy'
import { storedPolicyActor } from '../../gateway/proposalAuthors'
import { withRealValues, RealValuesType } from '../../gateway/proposalDetokenization'
import { CaseRoute, CaseStatus } from '../../../contract/cases/caseEnums'
import { ProposalSource, ProposalStatus } from '../../../contract/gateway/proposal'
import { canSeeRoute, hiddenRouteFor } from '../roleAccess'
import { ProposalOutcomeType } from '../../gateway/proposalOutcomes'
import { PolicyDecisionType } from '../../../contract/gateway/policyDecision'
import { EscalationKind } from '../../../contract/api/caseDetailApi'
import { CaseListSort } from '../../../contract/api/caseListApi'

import type { CaseListFilter, CaseRecord, CaseStore } from '../../cases/caseStore'
import type { AuditSnapshot, CaseViewReader, ProposalSnapshot } from './caseViewRepository'
import type { Gateway } from '../../gateway/proposals/gatewayService'
import type { LedgerEntry, LedgerReader } from '../../ledger/ledger'
import type { CaseDetail, LedgerPreview, ProposalView } from '../../../contract/api/caseDetailApi'
import type { CaseListQuery, CaseListResponse, CaseSummary } from '../../../contract/api/caseListApi'
import type { CaseId, PaymentId } from '../../../contract/ids/entityIds'
import type { Session } from '../../../contract/auth/session'

/** What the case query service is built from. */
export interface CaseQueryDependencies {
  readonly cases: CaseStore
  readonly views: CaseViewReader
  readonly gateway: Gateway
  readonly accounts: LedgerReader
}

/** Cases on one page of the queue: a screenful to work through, small enough to load at once. */
const CASE_PAGE_SIZE = 50
const REFERENCE_PREFIX = 'PAY-'
const REFERENCE_LENGTH = 8

/** The policy outcome of a proposal, for the approvals count and the dry run. */
type PolicyView = LedgerPreview['policy']

function toListFilter(query: CaseListQuery, excludeRoute: CaseRoute | undefined): CaseListFilter {
  return {
    ...(query.status === undefined ? {} : { status: query.status }),
    ...(query.rail === undefined ? {} : { rail: query.rail }),
    ...(query.route === undefined ? {} : { route: query.route }),
    ...(excludeRoute === undefined ? {} : { excludeRoute }),
  }
}

/** The short name of a payment shown in lists and the audit log: the start of its id. */
export function paymentReference(paymentId: PaymentId): string {
  return `${REFERENCE_PREFIX}${paymentId.slice(0, REFERENCE_LENGTH).toUpperCase()}`
}

/** The queue row of a case. */
export function toCaseSummary(record: CaseRecord): CaseSummary {
  const { payment, failureReasonCode } = record.evidence

  return {
    id: record.id,
    paymentId: record.paymentId,
    reference: paymentReference(record.paymentId),
    rail: payment.rail,
    amount: payment.amount,
    currency: payment.currency,
    reasonCode: failureReasonCode ?? null,
    route: record.route,
    status: record.status,
    createdAt: record.createdAt.toISOString(),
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

/** What sanctions screening matches on the case's payment parties, as the compliance specialist sees it. */
function screeningMatchOf(record: CaseRecord): CaseDetail['screeningMatch'] {
  const { debtor, creditor } = record.evidence.payment
  const result = screenPayment({ debtor, creditor })

  if (result.type !== ScreeningResultType.ScreeningMatch) return null

  return {
    party: result.party,
    basis: result.basis,
    listedName: result.entry.name,
    program: result.entry.program,
    matchedOn: result.matchedOn,
    score: result.score,
  }
}

function toTrailEntry(entry: AuditSnapshot): CaseDetail['auditTrail'][number] {
  return {
    at: entry.at.toISOString(),
    actor: entry.actor,
    event: entry.event,
    action: entry.action,
    decision: entry.decision,
    reason: entry.reason,
  }
}

/** The audit events that always move a case to escalated: the processor or the opener, and the agent's own escalation. */
const ESCALATED_EVENTS: ReadonlySet<string> = new Set([ESCALATED_EVENT, GatewayEvent.CaseEscalatedByProposal])

/**
 * The actors whose blocked proposal escalates the case: the gateway invalidating an open proposal, and a rules or
 * agent proposal policy blocks. A person's blocked proposal leaves the case as it was.
 */
const ESCALATING_BLOCKERS: ReadonlySet<string> = new Set([
  INVALIDATION_ACTOR,
  ProposalSource.Rules,
  ProposalSource.Agent,
])

/** The latest escalation of a case, from its audit trail (oldest first), or null when none is recorded. */
function escalationOf(audit: readonly AuditSnapshot[]): CaseDetail['escalation'] {
  const entry = audit.findLast(
    (candidate) =>
      ESCALATED_EVENTS.has(candidate.event) ||
      candidate.event === GatewayEvent.ProposalRejected ||
      (candidate.event === GatewayEvent.ProposalBlocked && ESCALATING_BLOCKERS.has(candidate.actor)),
  )

  if (entry === undefined) return null

  return {
    at: entry.at.toISOString(),
    actor: entry.actor,
    reason: entry.reason,
    kind: entry.event === GatewayEvent.ProposalRejected ? EscalationKind.Rejected : EscalationKind.Escalated,
  }
}

/** Reads the case queue and the case detail, over the case tables and the gateway's dry run. */
export class CaseQueryService {
  constructor(private readonly _deps: CaseQueryDependencies) {}

  /**
   * One page of the cases that match the query, oldest first unless asked otherwise, with how many match in all and
   * how many are in each status (the tabs). `ops` does not get compliance cases, only how many there are.
   */
  public async list(query: CaseListQuery, session: Session): Promise<CaseListResponse> {
    const excludeRoute = hiddenRouteFor(session.role)
    const filter = toListFilter(query, excludeRoute)
    const { status: _status, ...withoutStatus } = filter
    const page = query.page ?? 1
    const window = {
      sort: query.sort ?? CaseListSort.Oldest,
      limit: CASE_PAGE_SIZE,
      offset: (page - 1) * CASE_PAGE_SIZE,
    }

    const [records, total, statusCounts, hiddenComplianceCount] = await Promise.all([
      this._deps.cases.listCases(filter, window),
      this._deps.cases.countCases(filter),
      this._deps.cases.countByStatus(withoutStatus),
      excludeRoute === undefined ? Promise.resolve(0) : this._deps.cases.countByRoute(CaseRoute.Compliance),
    ])

    return {
      cases: records.map(toCaseSummary),
      total,
      page,
      pageSize: CASE_PAGE_SIZE,
      statusCounts,
      hiddenComplianceCount,
    }
  }

  /**
   * One case with its evidence (real values), proposal, dry run and audit trail.
   * @throws NotFoundError when the case does not exist or the reader's role may not see it
   */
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
      reviewerActions: [...reviewerActions(record.evidence)],
      screeningMatch: record.route === CaseRoute.Compliance ? screeningMatchOf(record) : null,
      auditTrail: audit.map(toTrailEntry),
      // A compliance case is with a person because of the hold, which a reviewer's blocked resend can set; its trail may
      // hold an older, unrelated escalation, so none is given.
      escalation:
        record.status === CaseStatus.Escalated && record.route !== CaseRoute.Compliance ? escalationOf(audit) : null,
    }
  }

  /** The dry run exists while a proposal waits for approval. */
  private async _preview(
    record: CaseRecord,
    snapshot: ProposalSnapshot,
    view: ViewedProposal,
  ): Promise<LedgerPreview | null> {
    if (snapshot.status !== ProposalStatus.Open || record.status !== CaseStatus.NeedsReview) return null
    const preview = await this._deps.gateway.peek(snapshot.id)

    if (preview.type === ProposalOutcomeType.ProposalInvalidated) {
      return { entries: [], policy: { type: PolicyDecisionType.PolicyBlocked, reason: preview.reason } }
    }

    return { entries: await this._namedEntries(preview.entries), policy: view.policy }
  }

  private async _namedEntries(entries: readonly LedgerEntry[]): Promise<LedgerPreview['entries']> {
    const names = new Map((await this._deps.accounts.listAccounts()).map((account) => [account.id, account.name]))

    return entries.map((entry) => ({
      accountId: entry.accountId,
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
