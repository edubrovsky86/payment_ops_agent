import { describe, expect, it, vi } from 'vitest'

import { CaseActionService } from '../caseActionService'
import { caseDetail, mockService } from '../../__tests__/mockAppServices'
import { evidenceFixture } from '../../../gateway/__tests__/evidenceFixture'
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../../errors'
import { createLogger } from '../../../logger'
import { MockCaseStore } from '../../../testing/mocks/mockCaseStore'
import { MockCaseViewReader } from './mockCaseViewReader'
import { MockGateway } from '../../../testing/mocks/mockGateway'
import { ProposalChangedError } from '../../../gateway/gatewayDecisions'
import { CaseRoute, CaseStatus } from '../../../../contract/cases/caseEnums'
import { caseIdSchema, paymentIdSchema, proposalIdSchema } from '../../../../contract/ids/entityIds'
import { ProposalStatus, proposalSchema } from '../../../../contract/gateway/proposal'

import type { CaseRecord } from '../../../cases/caseStore'
import type { CustomerReplyRepository } from '../../../cases/customerReplyRepository'
import type { StoredPaymentSender } from '../caseActionService'
import type { CaseQueryService } from '../caseQueryService'
import type { ProposalSnapshot } from '../caseViewRepository'
import type { ApprovalOutcome, RejectionOutcome, SubmittedProposal } from '../../../gateway/proposalOutcomes'

const CASE_ID = caseIdSchema.parse('case-1')
const PROPOSAL_ID = proposalIdSchema.parse('proposal-1')
const OTHER_PROPOSAL_ID = proposalIdSchema.parse('proposal-2')
const OPS = { role: 'ops', displayName: 'Ada' } as const
const COMPLIANCE = { role: 'compliance', displayName: 'Dana' } as const
const PROPOSAL = proposalSchema.parse({
  action: 'return_to_sender',
  params: {},
  confidence: 'high',
  reasoning: 'closed',
  evidenceRefs: [],
})

function caseRecord(route: CaseRoute): CaseRecord {
  return {
    id: CASE_ID,
    paymentId: paymentIdSchema.parse('payment-1'),
    status: CaseStatus.NeedsReview,
    route,
    evidence: evidenceFixture({ route }),
    attempts: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  }
}

function snapshot(status: ProposalStatus): ProposalSnapshot {
  return {
    id: PROPOSAL_ID,
    caseId: CASE_ID,
    source: 'rules',
    status,
    author: 'rules',
    model: null,
    promptVersion: null,
    createdAt: new Date(),
    proposal: PROPOSAL,
    approvals: [],
  }
}

interface Options {
  readonly route?: CaseRoute
  readonly proposal?: ProposalSnapshot | undefined
  readonly approval?: ApprovalOutcome
  readonly rejection?: RejectionOutcome
  readonly submission?: SubmittedProposal
}

function setup(options: Options = {}) {
  const cases = new MockCaseStore()
  cases.findCase.mockResolvedValue(caseRecord(options.route ?? CaseRoute.Agent))

  const views = new MockCaseViewReader()
  views.findLatestProposal.mockResolvedValue('proposal' in options ? options.proposal : snapshot(ProposalStatus.Open))

  const gateway = new MockGateway()
  const approve = gateway.approve.mockResolvedValue(
    options.approval ?? { type: 'approvalRecorded', approvals: 1, approvalsRequired: 2 },
  )
  const reject = gateway.reject.mockResolvedValue(options.rejection ?? { type: 'proposalRejected' })

  const submit = gateway.submit.mockResolvedValue(
    options.submission ?? ({ type: 'proposalStored', proposalId: PROPOSAL_ID } as const),
  )

  const recordReply = vi.fn<CustomerReplyRepository['recordReply']>(() => Promise.resolve())
  const sendCreated = vi.fn(() => Promise.resolve())
  const detail = vi.fn(() => Promise.resolve(caseDetail()))

  const service = new CaseActionService({
    cases,
    views,
    gateway,
    replies: mockService<CustomerReplyRepository>({ recordReply }),
    details: mockService<CaseQueryService>({ detail }),
    sender: mockService<StoredPaymentSender>({ sendCreated }),
    logger: createLogger('silent'),
  })

  return { service, approve, reject, submit, recordReply, sendCreated, detail }
}

describe('CaseActionService', () => {
  describe('approve', () => {
    const SHOWN = { proposalId: PROPOSAL_ID }

    it('approves the shown proposal as the session user and returns the case detail', async () => {
      const { service, approve, detail } = setup()

      const result = await service.approve(CASE_ID, OPS, SHOWN)

      expect(result).toStrictEqual(caseDetail())

      expect(approve).toHaveBeenCalledWith({
        proposalId: PROPOSAL_ID,
        approver: { type: 'userActor', name: 'Ada', role: 'ops' },
      })

      expect(detail).toHaveBeenCalledWith(CASE_ID, OPS)
    })

    it('passes the reviewer note to the gateway', async () => {
      const { service, approve } = setup()

      await service.approve(CASE_ID, OPS, { proposalId: PROPOSAL_ID, note: 'Checked with the customer' })

      expect(approve).toHaveBeenCalledWith({
        proposalId: PROPOSAL_ID,
        approver: { type: 'userActor', name: 'Ada', role: 'ops' },
        note: 'Checked with the customer',
      })
    })

    it('sends the resent payment to its rail after the last approval', async () => {
      const resentPaymentId = paymentIdSchema.parse('payment-2')

      const { service, sendCreated } = setup({
        approval: { type: 'proposalExecuted', action: 'resend_corrected', caseStatus: 'closed', resentPaymentId },
      })

      await service.approve(CASE_ID, OPS, SHOWN)

      expect(sendCreated).toHaveBeenCalledWith(resentPaymentId)
    })

    it('does not fail the approval when the rail cannot be reached', async () => {
      const { service, sendCreated } = setup({
        approval: {
          type: 'proposalExecuted',
          action: 'resend_corrected',
          caseStatus: 'closed',
          resentPaymentId: paymentIdSchema.parse('payment-2'),
        },
      })

      sendCreated.mockRejectedValue(new Error('rail down'))

      await expect(service.approve(CASE_ID, OPS, SHOWN)).resolves.toStrictEqual(caseDetail())
    })

    it.each([
      [{ type: 'approvalRefused', code: 'role_not_permitted', reason: 'wrong role' } as const, ForbiddenError],
      [{ type: 'proposalInvalidated', reason: 'unknown token' } as const, ConflictError],
    ])('maps %j to an error', async (approval, error) => {
      const { service } = setup({ approval })

      await expect(service.approve(CASE_ID, OPS, SHOWN)).rejects.toThrow(error)
    })

    it('refuses as changed when a newer proposal superseded the shown one, and approves nothing', async () => {
      const { service, approve } = setup({ proposal: { ...snapshot(ProposalStatus.Open), id: OTHER_PROPOSAL_ID } })

      await expect(service.approve(CASE_ID, OPS, SHOWN)).rejects.toThrow(ProposalChangedError)
      expect(approve).not.toHaveBeenCalled()
    })

    it('leaves a decided proposal to the gateway, which refuses it under the case lock', async () => {
      const { service, approve } = setup({ proposal: snapshot(ProposalStatus.Approved) })

      approve.mockRejectedValue(new ProposalChangedError(ProposalStatus.Approved))

      await expect(service.approve(CASE_ID, OPS, SHOWN)).rejects.toThrow(ProposalChangedError)
    })

    it('is a conflict when the case has no proposal', async () => {
      const { service, approve } = setup({ proposal: undefined })

      await expect(service.approve(CASE_ID, OPS, SHOWN)).rejects.toThrow(ConflictError)
      expect(approve).not.toHaveBeenCalled()
    })

    it('hides a compliance case from ops', async () => {
      const { service, approve } = setup({ route: CaseRoute.Compliance })

      await expect(service.approve(CASE_ID, OPS, SHOWN)).rejects.toThrow(NotFoundError)
      expect(approve).not.toHaveBeenCalled()
    })

    it('lets compliance act on a compliance case', async () => {
      const { service, approve } = setup({ route: CaseRoute.Compliance })

      await service.approve(CASE_ID, COMPLIANCE, SHOWN)

      expect(approve).toHaveBeenCalledOnce()
    })
  })

  describe('reject', () => {
    it('rejects the shown proposal with the note as the session user', async () => {
      const { service, reject } = setup()

      await service.reject(CASE_ID, OPS, { proposalId: PROPOSAL_ID, note: 'wrong beneficiary' })

      expect(reject).toHaveBeenCalledWith({
        proposalId: PROPOSAL_ID,
        reviewer: { type: 'userActor', name: 'Ada', role: 'ops' },
        note: 'wrong beneficiary',
      })
    })

    it('refuses as changed when a newer proposal superseded the shown one, and rejects nothing', async () => {
      const { service, reject } = setup({ proposal: { ...snapshot(ProposalStatus.Open), id: OTHER_PROPOSAL_ID } })

      await expect(service.reject(CASE_ID, OPS, { proposalId: PROPOSAL_ID, note: 'no' })).rejects.toThrow(
        ProposalChangedError,
      )
      expect(reject).not.toHaveBeenCalled()
    })

    it.each([
      [{ type: 'approvalRefused', code: 'role_not_permitted', reason: 'wrong role' } as const, ForbiddenError],
      [{ type: 'proposalInvalidated', reason: 'unknown token' } as const, ConflictError],
    ])('maps %j to an error', async (rejection, error) => {
      const { service } = setup({ rejection })

      await expect(service.reject(CASE_ID, OPS, { proposalId: PROPOSAL_ID, note: 'no' })).rejects.toThrow(error)
    })
  })

  describe('submitProposal', () => {
    it('submits a human proposal with the reviewer as author', async () => {
      const { service, submit } = setup()

      await service.submitProposal(CASE_ID, COMPLIANCE, PROPOSAL)

      expect(submit).toHaveBeenCalledWith({
        caseId: CASE_ID,
        proposal: PROPOSAL,
        author: { type: 'humanAuthor', displayName: 'Dana', role: 'compliance' },
      })
    })

    it.each([
      [{ type: 'proposalBlocked', reason: 'above the limit' } as const],
      [{ type: 'caseEscalatedByProposal', reason: 'x' } as const],
    ])('reports %j as a validation error', async (submission) => {
      const { service } = setup({ submission })

      await expect(service.submitProposal(CASE_ID, OPS, PROPOSAL)).rejects.toThrow(ValidationError)
    })
  })

  describe('reply', () => {
    it('records the reply and returns the case', async () => {
      const { service, recordReply } = setup()

      await service.reply(CASE_ID, OPS, 'the IBAN is DE89')

      expect(recordReply).toHaveBeenCalledWith(CASE_ID, { text: 'the IBAN is DE89', enteredBy: 'Ada' })
    })
  })
})
