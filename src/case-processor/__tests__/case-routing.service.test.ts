import { describe, expect, it, vi } from 'vitest'

import { AGENT_NOT_CONFIGURED_REASON, CaseRoutingService } from '../case-routing.service'
import { ConflictError, LeaseLostError, NotFoundError } from '../../../contract/errors/app.errors'
import { evidenceFixture } from '../../gateway/__tests__/evidence-fixture'
import { createLogger } from '../../logger/logger'
import { MockCaseStore } from '../../testing/mocks/mock-case-store'
import { MockGateway } from '../../testing/mocks/mock-gateway'
import { CaseRoute, CaseStatus } from '../../../contract/cases/case-enums.consts'
import { caseIdSchema, paymentIdSchema, proposalIdSchema } from '../../../contract/ids/entity-ids.types'

import type { SubmitProposalRequest } from '../../gateway/proposals/gateway.service'
import type { SubmittedProposal } from '../../gateway/proposals/submission/proposal-submission'
import type { EvidenceBundle } from '../../../contract/cases/evidence-bundle.types'
import type { CaseRecord } from '../../cases/case-store.types'
import type { CaseRoutingDependencies } from '../case-routing.service'
import type { ClaimedCase } from '../../cases/case-router.types'
import type { CaseAgent } from '../../agent/case-agent'

const CLAIMED: ClaimedCase = {
  caseId: caseIdSchema.parse('case-1'),
  lockedBy: 'worker-1',
  attempts: 1,
  leaseExpiresAt: new Date('2026-01-01T10:03:00.000Z'),
}

interface Setup {
  readonly router: CaseRoutingService
  readonly submit: MockGateway['submit']
  readonly escalate: ReturnType<typeof vi.fn<(claimed: ClaimedCase, reason: string) => Promise<boolean>>>
  readonly propose: ReturnType<typeof vi.fn<() => Promise<SubmitProposalRequest>>>
}

const PROPOSAL_ID = proposalIdSchema.parse('proposal-1')
const AGENT_REQUEST: SubmitProposalRequest = {
  caseId: CLAIMED.caseId,
  proposal: {
    action: 'request_info',
    params: { message: 'Please confirm the IBAN' },
    confidence: 'medium',
    reasoning: 'No corrected IBAN was found',
    evidenceRefs: [],
  },
  author: { type: 'agentAuthor', model: 'mock-model', promptVersion: 'v1' },
}

function record(evidence: EvidenceBundle): CaseRecord {
  return {
    id: CLAIMED.caseId,
    paymentId: paymentIdSchema.parse('payment-1'),
    status: CaseStatus.Processing,
    route: evidence.route,
    evidence,
    attempts: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  }
}

function closedAccount(): EvidenceBundle {
  return { ...evidenceFixture({ route: CaseRoute.Rules }), failureReasonCode: 'AC04' }
}

function sanctioned(): EvidenceBundle {
  const base = evidenceFixture()
  return {
    ...base,
    payment: { ...base.payment, creditor: { ...base.payment.creditor, name: 'Viktor Andreyevich Morozov' } },
  }
}

function setup(
  evidence: EvidenceBundle | undefined,
  options: { submitted?: SubmittedProposal; withAgent?: boolean; leaseHeld?: boolean } = {},
): Setup {
  const gateway = new MockGateway()
  const submit = gateway.submit.mockImplementation(() =>
    Promise.resolve(options.submitted ?? { type: 'proposalStored', proposalId: PROPOSAL_ID }),
  )

  const escalate = vi.fn<(claimed: ClaimedCase, reason: string) => Promise<boolean>>(() =>
    Promise.resolve(options.leaseHeld ?? true),
  )

  const propose = vi.fn<() => Promise<SubmitProposalRequest>>(() => Promise.resolve(AGENT_REQUEST))

  const cases = new MockCaseStore()
  cases.findCase.mockResolvedValue(evidence === undefined ? undefined : record(evidence))

  // CaseAgent has private members; the router calls only `propose`.
  const agent: Pick<CaseAgent, 'propose'> = { propose }

  const deps: CaseRoutingDependencies = {
    cases,
    gateway,
    queue: { escalate, claimNext: vi.fn(), release: vi.fn() },
    logger: createLogger('silent'),
    ...(options.withAgent === false ? {} : { agent: agent as CaseAgent }),
  }

  return { router: new CaseRoutingService(deps), submit, escalate, propose }
}

describe('CaseRoutingService', () => {
  describe('routeCase', () => {
    describe('when a rule decides', () => {
      it('submits the rule proposal with the lease holder and never calls the agent', async () => {
        const { router, submit, propose } = setup(closedAccount())

        const outcome = await router.routeCase(CLAIMED)

        expect({ outcome, request: submit.mock.calls[0]?.[0], agentCalled: propose.mock.calls.length }).toMatchObject({
          outcome: { type: 'caseProposed', proposalId: PROPOSAL_ID },
          request: { caseId: CLAIMED.caseId, author: { type: 'rulesAuthor' }, lockedBy: 'worker-1' },
          agentCalled: 0,
        })
      })
    })

    describe('when screening matches', () => {
      it('escalates without rules, agent or gateway', async () => {
        const { router, submit, escalate, propose } = setup(sanctioned())

        const outcome = await router.routeCase(CLAIMED)

        expect({ outcome, submitted: submit.mock.calls.length, agentCalled: propose.mock.calls.length }).toStrictEqual({
          outcome: { type: 'caseEscalated', reason: expect.stringContaining('Compliance route') },
          submitted: 0,
          agentCalled: 0,
        })

        expect(escalate).toHaveBeenCalledWith(CLAIMED, expect.stringContaining('Compliance route'))
      })

      it('reports a lost lease when the escalation did not apply', async () => {
        const { router } = setup(sanctioned(), { leaseHeld: false })

        expect(await router.routeCase(CLAIMED)).toStrictEqual({ type: 'caseLeaseLost' })
      })
    })

    describe('when no rule covers the case', () => {
      it('submits the agent proposal with the lease holder', async () => {
        const { router, submit, propose } = setup(evidenceFixture())

        const outcome = await router.routeCase(CLAIMED)

        expect({ outcome, request: submit.mock.calls[0]?.[0], agentCalls: propose.mock.calls.length }).toStrictEqual({
          outcome: { type: 'caseProposed', proposalId: PROPOSAL_ID },
          request: { ...AGENT_REQUEST, lockedBy: 'worker-1' },
          agentCalls: 1,
        })
      })

      it('escalates as "agent not configured" when there is no agent', async () => {
        const { router, escalate, submit } = setup(evidenceFixture(), { withAgent: false })

        const outcome = await router.routeCase(CLAIMED)

        expect({ outcome, submitted: submit.mock.calls.length }).toStrictEqual({
          outcome: { type: 'caseEscalated', reason: AGENT_NOT_CONFIGURED_REASON },
          submitted: 0,
        })

        expect(escalate).toHaveBeenCalledWith(CLAIMED, AGENT_NOT_CONFIGURED_REASON)
      })
    })

    describe('when the gateway answers', () => {
      it.each([
        [{ type: 'proposalBlocked', reason: 'too large' } as const],
        [{ type: 'caseEscalatedByProposal', reason: 'agent unsure' } as const],
      ])('maps %j to an escalation with its reason', async (submitted) => {
        const { router } = setup(closedAccount(), { submitted })

        expect(await router.routeCase(CLAIMED)).toStrictEqual({ type: 'caseEscalated', reason: submitted.reason })
      })

      it('maps a lost lease to a lost lease', async () => {
        const { router, submit } = setup(closedAccount())

        submit.mockRejectedValue(new LeaseLostError('taken over'))

        expect(await router.routeCase(CLAIMED)).toStrictEqual({ type: 'caseLeaseLost' })
      })

      it('lets any other conflict through, so it is logged as one and not as a lost lease', async () => {
        const { router, submit } = setup(closedAccount())
        const conflict = new ConflictError('The case moved on while the proposal was checked')

        submit.mockRejectedValue(conflict)

        await expect(router.routeCase(CLAIMED)).rejects.toBe(conflict)
      })

      it('lets infrastructure errors through', async () => {
        const { router, submit } = setup(closedAccount())

        submit.mockRejectedValue(new Error('connection lost'))

        await expect(router.routeCase(CLAIMED)).rejects.toThrow('connection lost')
      })
    })

    describe('when the case does not exist', () => {
      it('throws NotFoundError', async () => {
        const { router } = setup(undefined)

        await expect(router.routeCase(CLAIMED)).rejects.toThrow(NotFoundError)
      })
    })
  })
})
