import { describe, expect, it } from 'vitest'

import { CaseQueryService } from '../case-query.service'
import { evidenceFixture } from '../../../gateway/__tests__/evidence-fixture'
import { NotFoundError } from '../../../../contract/errors/app.errors'
import { MockCaseStore } from '../../../testing/mocks/mock-case-store'
import { MockCaseViewReader } from './mock-case-view-reader'
import { MockLedgerReader } from '../../../testing/mocks/mock-ledger-reader'
import { MockGateway } from '../../../testing/mocks/mock-gateway'
import { CaseRoute, CaseStatus } from '../../../../contract/cases/case-enums.consts'
import {
  accountIdSchema,
  caseIdSchema,
  paymentIdSchema,
  proposalIdSchema,
} from '../../../../contract/ids/entity-ids.types'
import { toMinorUnits } from '../../../../contract/money/minor-units'
import { proposalSchema, ProposalStatus } from '../../../../contract/gateway/proposal.types'

import type { CaseRecord } from '../../../cases/case-store.types'
import { EscalationKind } from '../../../../contract/api/case-detail-api.types'
import type { AuditSnapshot, ProposalSnapshot } from '../case-view.repository'
import type { FixPreview } from '../../../gateway/proposals/fix-plan/fix-preview'
import type { ProposalInvalidated } from '../../../gateway/proposals/decisions/decision-outcome.types'
import type { EvidenceBundle } from '../../../../contract/cases/evidence-bundle.types'

const OPS = { role: 'ops', displayName: 'Ada' } as const

const COMPLIANCE = { role: 'compliance', displayName: 'Dana' } as const

const CASE_ID = caseIdSchema.parse('case-1')
const PROPOSAL_ID = proposalIdSchema.parse('proposal-1')
const SUSPENSE = accountIdSchema.parse('suspense_sepa')
const CREDITOR_TOKEN_PROPOSAL = proposalSchema.parse({
  action: 'resend_corrected',
  params: { creditorAccount: '[IBAN:creditor]' },
  confidence: 'medium',
  reasoning: 'corrected',
  evidenceRefs: [],
})

function caseRecord(overrides: Partial<CaseRecord> = {}): CaseRecord {
  const evidence: EvidenceBundle = { ...evidenceFixture({ route: CaseRoute.Agent }), failureReasonCode: 'AC01' }

  return {
    id: CASE_ID,
    paymentId: paymentIdSchema.parse('payment-1'),
    status: CaseStatus.NeedsReview,
    route: CaseRoute.Agent,
    evidence,
    attempts: 1,
    createdAt: new Date('2026-01-01T10:00:00.000Z'),
    updatedAt: new Date('2026-01-01T10:00:00.000Z'),
    ...overrides,
  }
}

function agentSnapshot(status: ProposalStatus = ProposalStatus.Open): ProposalSnapshot {
  return {
    id: PROPOSAL_ID,
    caseId: CASE_ID,
    source: 'agent',
    status,
    author: 'agent',
    model: 'mock-model',
    promptVersion: 'v1',
    createdAt: new Date('2026-01-01T10:01:00.000Z'),
    proposal: CREDITOR_TOKEN_PROPOSAL,
    approvals: [{ reviewer: 'Ben', decision: 'approve', note: null, at: new Date('2026-01-01T10:02:00.000Z') }],
  }
}

function setup(
  options: {
    record?: CaseRecord | undefined
    snapshot?: ProposalSnapshot | undefined
    preview?: FixPreview | ProposalInvalidated
    audit?: readonly AuditSnapshot[]
  } = {},
) {
  const cases = new MockCaseStore()
  cases.findCase.mockResolvedValue('record' in options ? options.record : caseRecord())
  const listCases = cases.listCases.mockResolvedValue([caseRecord()])
  const countByStatus = cases.countByStatus.mockResolvedValue({
    new: 0,
    processing: 0,
    needs_review: 1,
    awaiting_info: 0,
    escalated: 0,
    closed: 0,
  })
  cases.countCases.mockResolvedValue(51)
  cases.countByRoute.mockResolvedValue(2)

  const views = new MockCaseViewReader()
  views.findLatestProposal.mockResolvedValue('snapshot' in options ? options.snapshot : undefined)
  views.listCaseAudit.mockResolvedValue(
    options.audit ?? [
      {
        id: 'a1',
        at: new Date('2026-01-01T10:00:00.000Z'),
        caseId: CASE_ID,
        actor: 'system',
        event: 'case_opened',
        action: null,
        decision: 'allowed',
        reason: 'Case opened on route agent',
        reference: null,
        paymentId: null,
      },
    ],
  )

  const gateway = new MockGateway()
  const preview = gateway.peek.mockResolvedValue(
    options.preview ?? {
      type: 'fixPreview',
      entries: [{ accountId: SUSPENSE, amount: toMinorUnits(-10_000n), currency: 'EUR' }],
    },
  )

  const accounts = new MockLedgerReader()
  accounts.listAccounts.mockResolvedValue([{ id: SUSPENSE, name: 'suspense_sepa', kind: 'system', currency: 'EUR' }])

  const service = new CaseQueryService({ cases, views, gateway, accounts })

  return { service, preview, listCases, countByStatus }
}

describe('CaseQueryService', () => {
  describe('list', () => {
    it('lists the cases and tells ops how many compliance cases are hidden', async () => {
      const { service, listCases } = setup()

      const result = await service.list({ status: 'needs_review' }, OPS)

      expect({ count: result.cases.length, hidden: result.hiddenComplianceCount }).toStrictEqual({
        count: 1,
        hidden: 2,
      })

      expect(listCases).toHaveBeenCalledWith(
        { status: 'needs_review', excludeRoute: 'compliance' },
        { sort: 'oldest', limit: 50, offset: 0 },
      )
    })

    it('pages the queue, counts every match, and counts each status without the status filter', async () => {
      const { service, listCases, countByStatus } = setup()

      const result = await service.list({ status: 'needs_review', rail: 'sepa', sort: 'newest', page: 2 }, OPS)

      expect({ total: result.total, page: result.page, pageSize: result.pageSize }).toStrictEqual({
        total: 51,
        page: 2,
        pageSize: 50,
      })
      expect(listCases).toHaveBeenCalledWith(
        { status: 'needs_review', rail: 'sepa', excludeRoute: 'compliance' },
        { sort: 'newest', limit: 50, offset: 50 },
      )
      expect(countByStatus).toHaveBeenCalledWith({ rail: 'sepa', excludeRoute: 'compliance' })
    })

    it('shows compliance everything and no hidden count', async () => {
      const { service, listCases } = setup()

      const result = await service.list({}, COMPLIANCE)

      expect(result.hiddenComplianceCount).toBe(0)
      expect(listCases).toHaveBeenCalledWith({}, { sort: 'oldest', limit: 50, offset: 0 })
    })
  })

  describe('detail of a sanctions match', () => {
    /** A case whose beneficiary is an alias on the sample sanctions list. */
    function matching(route: CaseRoute): CaseRecord {
      const base = caseRecord({ route })
      const payment = {
        ...base.evidence.payment,
        creditor: { ...base.evidence.payment.creditor, name: 'Viktor Morozoff' },
      }

      return { ...base, evidence: { ...base.evidence, route, payment } }
    }

    it('shows a compliance specialist what matched: party, list entry, programme and score', async () => {
      const { service } = setup({ record: matching(CaseRoute.Compliance) })

      const detail = await service.detail(CASE_ID, COMPLIANCE)

      expect(detail.screeningMatch).toMatchObject({
        party: 'creditor',
        basis: 'name',
        listedName: 'Viktor Andreyevich Morozov',
        program: 'SAMPLE-RUSSIA',
        matchedOn: 'Viktor Morozoff',
      })
      expect(detail.screeningMatch?.score).toBeGreaterThanOrEqual(0.85)
    })

    it('shows nothing for a compliance case with clean parties, or for a case on another route', async () => {
      const clean = setup({ record: caseRecord({ route: CaseRoute.Compliance }) }).service
      const rules = setup({ record: matching(CaseRoute.Rules) }).service

      expect((await clean.detail(CASE_ID, COMPLIANCE)).screeningMatch).toBeNull()
      expect((await rules.detail(CASE_ID, OPS)).screeningMatch).toBeNull()
    })
  })

  describe('detail', () => {
    it('is not found for a missing case and for a compliance case seen by ops', async () => {
      const missing = setup({ record: undefined }).service
      const hidden = setup({ record: caseRecord({ route: CaseRoute.Compliance }) }).service

      await expect(missing.detail(CASE_ID, OPS)).rejects.toThrow(NotFoundError)
      await expect(hidden.detail(CASE_ID, OPS)).rejects.toThrow(NotFoundError)
      await expect(hidden.detail(CASE_ID, COMPLIANCE)).resolves.toMatchObject({ proposal: null })
    })

    it('shows the evidence and the audit trail of a case without a proposal', async () => {
      const { service } = setup()

      const detail = await service.detail(CASE_ID, OPS)

      expect({ proposal: detail.proposal, preview: detail.ledgerPreview, trail: detail.auditTrail }).toStrictEqual({
        proposal: null,
        preview: null,
        trail: [
          {
            at: '2026-01-01T10:00:00.000Z',
            actor: 'system',
            event: 'case_opened',
            action: null,
            decision: 'allowed',
            reason: 'Case opened on route agent',
          },
        ],
      })
    })

    it('says who escalated an escalated case and why, from the latest escalation in its trail', async () => {
      const entry = (at: string, actor: string, event: string, reason: string): AuditSnapshot => ({
        id: at,
        at: new Date(at),
        caseId: CASE_ID,
        actor,
        event,
        action: null,
        decision: 'allowed',
        reason,
        reference: null,
        paymentId: null,
      })
      const { service } = setup({
        record: caseRecord({ status: CaseStatus.Escalated }),
        audit: [
          entry('2026-01-01T10:00:00.000Z', 'system', 'case_opened', 'Case opened on route agent'),
          entry('2026-01-01T10:01:00.000Z', 'case-processor-1', 'case_escalated', 'agent not configured'),
          entry('2026-01-01T10:09:00.000Z', 'Ana', 'proposal_rejected', 'Wrong beneficiary'),
        ],
      })

      expect((await service.detail(CASE_ID, OPS)).escalation).toStrictEqual({
        at: '2026-01-01T10:09:00.000Z',
        actor: 'Ana',
        reason: 'Wrong beneficiary',
        kind: EscalationKind.Rejected,
      })
    })

    it("counts the gateway invalidating a proposal as an escalation, but not a person's blocked proposal", async () => {
      const blocked = (at: string, actor: string, reason: string): AuditSnapshot => ({
        id: at,
        at: new Date(at),
        caseId: CASE_ID,
        actor,
        event: 'proposal_blocked',
        action: null,
        decision: 'blocked',
        reason,
        reference: null,
        paymentId: null,
      })
      const { service } = setup({
        record: caseRecord({ status: CaseStatus.Escalated }),
        audit: [
          blocked('2026-01-01T10:01:00.000Z', 'gateway', 'the payment changed'),
          blocked('2026-01-01T10:02:00.000Z', 'Ana', 'amount over the limit'),
        ],
      })

      expect((await service.detail(CASE_ID, OPS)).escalation).toStrictEqual({
        at: '2026-01-01T10:01:00.000Z',
        actor: 'gateway',
        reason: 'the payment changed',
        kind: EscalationKind.Escalated,
      })
    })

    it.each([
      ['a rules proposal blocked by policy', 'rules', 'proposal_blocked'],
      ['the agent escalating through its proposal', 'agent', 'case_escalated_by_proposal'],
    ])('counts %s as an escalation', async (_name, actor, event) => {
      const { service } = setup({
        record: caseRecord({ status: CaseStatus.Escalated }),
        audit: [
          {
            id: 'a1',
            at: new Date('2026-01-01T10:01:00.000Z'),
            caseId: CASE_ID,
            actor,
            event,
            action: null,
            decision: 'blocked',
            reason: 'over the limit',
            reference: null,
            paymentId: null,
          },
        ],
      })

      expect((await service.detail(CASE_ID, OPS)).escalation).toMatchObject({ actor, kind: EscalationKind.Escalated })
    })

    it('has no escalation for a compliance case, whose hold explains it', async () => {
      const { service } = setup({
        record: caseRecord({ status: CaseStatus.Escalated, route: CaseRoute.Compliance }),
        audit: [
          {
            id: 'a1',
            at: new Date('2026-01-01T10:01:00.000Z'),
            caseId: CASE_ID,
            actor: 'case-processor-1',
            event: 'case_escalated',
            action: null,
            decision: 'allowed',
            reason: 'agent not configured',
            reference: null,
            paymentId: null,
          },
        ],
      })

      expect((await service.detail(CASE_ID, COMPLIANCE)).escalation).toBeNull()
    })

    it('has no escalation for an escalated case whose trail records none', async () => {
      const { service } = setup({ record: caseRecord({ status: CaseStatus.Escalated }), audit: [] })

      expect((await service.detail(CASE_ID, OPS)).escalation).toBeNull()
    })

    it('has no escalation for a case that is not escalated', async () => {
      expect((await setup().service.detail(CASE_ID, OPS)).escalation).toBeNull()
    })

    it('shows an agent proposal with real values, the dry run and the approvals needed', async () => {
      const { service } = setup({ snapshot: agentSnapshot() })

      const detail = await service.detail(CASE_ID, OPS)

      expect(detail.proposal).toMatchObject({
        id: PROPOSAL_ID,
        proposal: { params: { creditorAccount: 'FR1420041010050500013M02606' } },
        approvals: [{ reviewer: 'Ben', decision: 'approve', note: null, at: '2026-01-01T10:02:00.000Z' }],
        approvalsRequired: 2,
      })

      expect(detail.ledgerPreview).toStrictEqual({
        entries: [{ accountId: SUSPENSE, accountName: 'suspense_sepa', amount: -10_000n, currency: 'EUR' }],
        policy: { type: 'policyAllowed', approvalsRequired: 2 },
      })
    })

    it('has no dry run for a proposal that is not open', async () => {
      const { service, preview } = setup({ snapshot: agentSnapshot(ProposalStatus.Rejected) })

      const detail = await service.detail(CASE_ID, OPS)

      expect({ preview: detail.ledgerPreview, called: preview.mock.calls.length }).toStrictEqual({
        preview: null,
        called: 0,
      })
    })

    it('shows a blocked policy when the gateway invalidated the proposal', async () => {
      const { service } = setup({
        snapshot: agentSnapshot(),
        preview: { type: 'proposalInvalidated', reason: 'unknown token' },
      })

      const detail = await service.detail(CASE_ID, OPS)

      expect(detail.ledgerPreview).toStrictEqual({
        entries: [],
        policy: { type: 'policyBlocked', reason: 'unknown token' },
      })
    })
  })
})
