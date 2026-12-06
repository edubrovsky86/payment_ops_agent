import { afterAll, describe, expect, it } from 'vitest'

import { ConflictError } from '../../../contract/errors/app.errors'
import { ProposalChangedError } from '../../../src/gateway/proposals/openProposal.errors'
import { SepaReasonCode } from '../../../contract/rails/reasonCodes'
import { CaseStatus } from '../../../contract/cases/case.enums'
import { LedgerReason } from '../../../contract/ledger/ledger.enums'
import {
  ANA,
  BEN,
  RULES_AUTHOR,
  balanceOf,
  createHarness,
  databases,
  openClaimedCase,
  proposal,
  reviewer,
  submitStored,
  transactionsOf,
} from './gatewayHarness'

afterAll(() => databases.dropAll())

const RETURN = proposal({ action: 'return_to_sender' })
const DUAL_APPROVAL_MAJOR = 10_000n
const REVIEWERS = 6

describe('GatewayService under concurrent decisions', () => {
  describe('when two reviewers approve a one-approval proposal at once', () => {
    it('posts once: one executes and the other gets a conflict', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.ClosedAccount })
      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })

      const results = await Promise.allSettled([
        h.gateway.approve({ caseId, proposalId, approver: ANA }),
        h.gateway.approve({ caseId, proposalId, approver: BEN }),
      ])

      const executed = results.filter((r) => r.status === 'fulfilled' && r.value.type === 'proposalExecuted')
      const conflicts = results.filter((r) => r.status === 'rejected' && r.reason instanceof ConflictError)

      expect([executed.length, conflicts.length]).toStrictEqual([1, 1])
      expect(await transactionsOf(h, LedgerReason.FixReturnToSender)).toHaveLength(1)
      expect(await balanceOf(h, 'suspense_sepa')).toBe(0n)
    })
  })

  describe('when many reviewers approve a two-approval proposal at once', () => {
    it('records exactly two approvals, posts once and conflicts the rest', async () => {
      const h = await createHarness()

      const { caseId } = await openClaimedCase(h, {
        reasonCode: SepaReasonCode.ClosedAccount,
        amountMajor: DUAL_APPROVAL_MAJOR,
      })

      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })
      const approvers = Array.from({ length: REVIEWERS }, (_, i) => reviewer(`Reviewer ${i}`))

      const results = await Promise.allSettled(
        approvers.map((approver) => h.gateway.approve({ caseId, proposalId, approver })),
      )

      const types = results.map((r) => (r.status === 'fulfilled' ? r.value.type : 'conflict'))

      expect(types.filter((type) => type === 'approvalRecorded')).toHaveLength(1)
      expect(types.filter((type) => type === 'proposalExecuted')).toHaveLength(1)
      expect(types.filter((type) => type === 'conflict')).toHaveLength(REVIEWERS - 2)
      expect(await h.db.selectFrom('approvals').select('reviewer').execute()).toHaveLength(2)
      expect(await transactionsOf(h, LedgerReason.FixReturnToSender)).toHaveLength(1)
      expect((await h.cases.findCase(caseId))?.status).toBe(CaseStatus.Closed)
    })
  })

  describe('when one reviewer approves a two-approval proposal at once under two spellings', () => {
    it('records one approval and posts nothing', async () => {
      const h = await createHarness()

      const { caseId } = await openClaimedCase(h, {
        reasonCode: SepaReasonCode.ClosedAccount,
        amountMajor: DUAL_APPROVAL_MAJOR,
      })

      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })
      const spellings = ['Ana Lopez', ' ANA LOPEZ ', 'ana lopez'].map((name) => reviewer(name))

      const results = await Promise.all(
        spellings.map((approver) => h.gateway.approve({ caseId, proposalId, approver })),
      )

      expect(results.map((result) => result.type).sort()).toStrictEqual([
        'approvalRecorded',
        'decisionReplayed',
        'decisionReplayed',
      ])
      expect(await h.db.selectFrom('approvals').select('reviewer').execute()).toHaveLength(1)
      expect(await transactionsOf(h, LedgerReason.FixReturnToSender)).toHaveLength(0)
      expect((await h.cases.findCase(caseId))?.status).toBe(CaseStatus.NeedsReview)
    })
  })

  describe('when one reviewer approves while another rejects', () => {
    it('lets exactly one decision win and never posts after a rejection', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.ClosedAccount })
      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })

      const results = await Promise.allSettled([
        h.gateway.approve({ caseId, proposalId, approver: ANA }),
        h.gateway.reject({ caseId, proposalId, reviewer: BEN, note: 'No' }),
      ])

      // The loser finds the proposal decided: a clean 409, not a deadlock or a 500.
      expect({
        fulfilled: results.filter((r) => r.status === 'fulfilled').length,
        refused: results.filter((r) => r.status === 'rejected' && r.reason instanceof ProposalChangedError).length,
      }).toStrictEqual({ fulfilled: 1, refused: 1 })

      const status = (await h.cases.findCase(caseId))?.status
      const posted = await transactionsOf(h, LedgerReason.FixReturnToSender)

      expect([status, posted.length]).toStrictEqual(
        status === CaseStatus.Closed ? [CaseStatus.Closed, 1] : [CaseStatus.Escalated, 0],
      )
    })
  })
})
