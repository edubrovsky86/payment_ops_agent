import { describe, expect, it } from 'vitest'

import { CaseQueryService } from '../caseQueryService'
import { evidenceFixture } from '../../../gateway/__tests__/evidenceFixture'
import { NotFoundError } from '../../../errors'
import { MockCaseStore } from '../../../testing/mocks/mockCaseStore'
import { MockCaseViewReader } from '../../../testing/mocks/mockCaseViewReader'
import { MockLedgerReader } from '../../../testing/mocks/mockLedgerReader'
import { MockProposalReviewer } from '../../../testing/mocks/mockProposalReviewer'
import { CaseRoute } from '../../../../contract/cases/caseRoute'
import { CaseStatus } from '../../../../contract/cases/caseStatus'
import { accountIdSchema, caseIdSchema, paymentIdSchema, proposalIdSchema } from '../../../../contract/ids/entityIds'
import { toMinorUnits } from '../../../../contract/money/minorUnits'
import { proposalSchema } from '../../../../contract/gateway/proposal'
import { ProposalStatus } from '../../../../contract/gateway/proposalStatus'

import type { CaseRecord } from '../../../cases/caseRecord'
import type { ProposalSnapshot } from '../../../gateway/caseViewSnapshots'
import type { FixPreview, ProposalInvalidated } from '../../../gateway/proposalOutcomes'
import type { EvidenceBundle } from '../../../../contract/cases/evidenceBundle'

const CASE_ID = caseIdSchema.parse('case-1')
const PROPOSAL_ID = proposalIdSchema.parse('proposal-1')
const SUSPENSE = accountIdSchema.parse('suspense_sepa')
const OPS = { role: 'ops', displayName: 'Ada' } as const
const COMPLIANCE = { role: 'compliance', displayName: 'Dana' } as const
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
  } = {},
) {
  const cases = new MockCaseStore()
  cases.findCase.mockResolvedValue('record' in options ? options.record : caseRecord())
  const listCases = cases.listCases.mockResolvedValue([caseRecord()])
  cases.countByRoute.mockResolvedValue(2)

  const views = new MockCaseViewReader()
  views.findLatestProposal.mockResolvedValue('snapshot' in options ? options.snapshot : undefined)
  views.listCaseAudit.mockResolvedValue([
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
    },
  ])

  const reviewer = new MockProposalReviewer()
  const preview = reviewer.peek.mockResolvedValue(
    options.preview ?? {
      type: 'fixPreview',
      entries: [{ accountId: SUSPENSE, amount: toMinorUnits(-10_000n), currency: 'EUR' }],
    },
  )

  const accounts = new MockLedgerReader()
  accounts.listAccounts.mockResolvedValue([{ id: SUSPENSE, name: 'suspense_sepa', kind: 'system', currency: 'EUR' }])

  const service = new CaseQueryService({ cases, views, reviewer, accounts })

  return { service, preview, listCases }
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

      expect(listCases).toHaveBeenCalledWith({ status: 'needs_review', excludeRoute: 'compliance' })
    })

    it('shows compliance everything and no hidden count', async () => {
      const { service, listCases } = setup()

      const result = await service.list({}, COMPLIANCE)

      expect(result.hiddenComplianceCount).toBe(0)
      expect(listCases).toHaveBeenCalledWith({})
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
          { at: '2026-01-01T10:00:00.000Z', description: 'system: case_opened (allowed): Case opened on route agent' },
        ],
      })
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
        entries: [{ accountName: 'suspense_sepa', amount: -10_000n, currency: 'EUR' }],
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
