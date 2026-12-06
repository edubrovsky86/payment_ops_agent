import { PROPOSAL_CHANGED_ERROR_CODE } from '../../../../contract/api/case-action-api.types'
import { describe, expect, it, vi } from 'vitest'

import { CaseActionService } from '../case-action.service'
import { caseDetail, mockService } from '../../__tests__/mock-app-services'
import { evidenceFixture } from '../../../gateway/__tests__/evidence-fixture'
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../../../contract/errors/app.errors'
import { createLogger } from '../../../logger/logger'
import { MockCaseStore } from '../../../testing/mocks/mock-case-store'
import { MockGateway } from '../../../testing/mocks/mock-gateway'
import { ProposalChangedError } from '../../../gateway/proposals/open-proposal.errors'
import { CaseRoute, CaseStatus } from '../../../../contract/cases/case-enums.consts'
import { caseIdSchema, paymentIdSchema, proposalIdSchema } from '../../../../contract/ids/entity-ids.types'
import { ProposalStatus, proposalSchema } from '../../../../contract/gateway/proposal.types'

import type { CaseRecord } from '../../../cases/case-store.types'
import type { CustomerReplyRepository } from '../../../cases/customer-reply.repository'
import type { StoredPaymentSender } from '../stored-payment-sender'
import type { CaseQueryService } from '../case-query.service'
import type { ApprovalOutcome, RejectionOutcome } from '../../../gateway/proposals/decisions/decision-outcome.types'
import type { SubmittedProposal } from '../../../gateway/proposals/submission/proposal-submission'

const OPS = { role: 'ops', displayName: 'Ada' } as const

const COMPLIANCE = { role: 'compliance', displayName: 'Dana' } as const

interface Options {
  readonly route?: CaseRoute
  readonly approval?: ApprovalOutcome
  readonly rejection?: RejectionOutcome
  readonly submission?: SubmittedProposal
}

const CASE_ID = caseIdSchema.parse('case-1')
const PROPOSAL_ID = proposalIdSchema.parse('proposal-1')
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

function setup(options: Options = {}) {
  const cases = new MockCaseStore()
  cases.findCase.mockResolvedValue(caseRecord(options.route ?? CaseRoute.Agent))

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
    const ADA = { type: 'userActor', name: 'Ada', role: 'ops' } as const

    it('approves the shown proposal of this case as the session user and returns the case detail', async () => {
      const { service, approve, detail } = setup()

      const result = await service.approve(CASE_ID, OPS, SHOWN)

      expect(result).toStrictEqual(caseDetail())
      expect(approve).toHaveBeenCalledWith({ caseId: CASE_ID, proposalId: PROPOSAL_ID, approver: ADA })
      expect(detail).toHaveBeenCalledWith(CASE_ID, OPS)
    })

    it('passes the reviewer note to the gateway', async () => {
      const { service, approve } = setup()

      await service.approve(CASE_ID, OPS, { proposalId: PROPOSAL_ID, note: 'Checked with the customer' })

      expect(approve).toHaveBeenCalledWith({
        caseId: CASE_ID,
        proposalId: PROPOSAL_ID,
        approver: ADA,
        note: 'Checked with the customer',
      })
    })

    it('answers a replayed approval with the case as it stands, sending nothing', async () => {
      const { service, sendCreated } = setup({ approval: { type: 'decisionReplayed' } })

      await expect(service.approve(CASE_ID, OPS, SHOWN)).resolves.toStrictEqual(caseDetail())
      expect(sendCreated).not.toHaveBeenCalled()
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

    it('reports an invalidated proposal as changed, so the reviewer is offered the current one', async () => {
      const { service } = setup({ approval: { type: 'proposalInvalidated', reason: 'policy' } })

      await expect(service.approve(CASE_ID, OPS, SHOWN)).rejects.toMatchObject({ code: PROPOSAL_CHANGED_ERROR_CODE })
    })

    it.each([
      ['a superseded proposal', new ProposalChangedError(ProposalStatus.Superseded)],
      ['an unknown proposal, or one of another case', new NotFoundError('Proposal not found: proposal-1')],
    ])('passes on the gateway refusal of %s', async (_label, refusal) => {
      const { service, approve } = setup()

      approve.mockRejectedValue(refusal)

      await expect(service.approve(CASE_ID, OPS, SHOWN)).rejects.toBe(refusal)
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
    const SHOWN_WITH_NOTE = { proposalId: PROPOSAL_ID, note: 'wrong beneficiary' }

    it('rejects the shown proposal of this case with the note as the session user', async () => {
      const { service, reject } = setup()

      await service.reject(CASE_ID, OPS, SHOWN_WITH_NOTE)

      expect(reject).toHaveBeenCalledWith({
        caseId: CASE_ID,
        proposalId: PROPOSAL_ID,
        reviewer: { type: 'userActor', name: 'Ada', role: 'ops' },
        note: 'wrong beneficiary',
      })
    })

    it('answers a replayed rejection with the case as it stands', async () => {
      const { service } = setup({ rejection: { type: 'decisionReplayed' } })

      await expect(service.reject(CASE_ID, OPS, SHOWN_WITH_NOTE)).resolves.toStrictEqual(caseDetail())
    })

    it('hides a compliance case from ops', async () => {
      const { service, reject } = setup({ route: CaseRoute.Compliance })

      await expect(service.reject(CASE_ID, OPS, SHOWN_WITH_NOTE)).rejects.toThrow(NotFoundError)
      expect(reject).not.toHaveBeenCalled()
    })

    it.each([
      [{ type: 'approvalRefused', code: 'role_not_permitted', reason: 'wrong role' } as const, ForbiddenError],
      [{ type: 'proposalInvalidated', reason: 'unknown token' } as const, ConflictError],
    ])('maps %j to an error', async (rejection, error) => {
      const { service } = setup({ rejection })

      await expect(service.reject(CASE_ID, OPS, SHOWN_WITH_NOTE)).rejects.toThrow(error)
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
