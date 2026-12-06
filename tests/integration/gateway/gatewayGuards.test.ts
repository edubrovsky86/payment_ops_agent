import { afterAll, describe, expect, it } from 'vitest'

import { ConflictError, LeaseLostError, ValidationError } from '../../../contract/errors/app.errors'
import { buildTokenMap } from '../../../src/pseudonym/buildTokenMap'
import { SepaReasonCode } from '../../../contract/rails/reasonCodes'
import { AuditDecision, CaseStatus } from '../../../contract/cases/case.enums'
import { accountIdSchema } from '../../../contract/ids/entityIds.types'
import { LedgerReason } from '../../../contract/ledger/ledger.enums'
import { ProposalStatus } from '../../../contract/gateway/proposal.types'
import { Role } from '../../../contract/auth/session.types'
import {
  AGENT_AUTHOR,
  ANA,
  BEN,
  CORRECTED_IBAN,
  RULES_AUTHOR,
  addCustomerMessage,
  changeEvidence,
  createHarness,
  databases,
  openClaimedCase,
  previewEntries,
  proposal,
  submit,
  submitStored,
  transactionsOf,
} from './gatewayHarness'

import type { Harness } from './gatewayHarness'
import type { CaseId } from '../../../contract/ids/entityIds.types'

afterAll(() => databases.dropAll())

const RETURN = proposal({ action: 'return_to_sender' })
const OTHER_WORKER = 'worker-2'
const LEASE_MS = 60_000

function resend(params: Record<string, string>): ReturnType<typeof proposal> {
  return proposal({ action: 'resend_corrected', params })
}

/** An agent proposal that holds the token of an IBAN the customer wrote in a message. */
async function agentResendWithMessageToken(h: Harness, caseId: CaseId): ReturnType<typeof submit> {
  await addCustomerMessage(h, caseId, `Please use ${CORRECTED_IBAN} instead`)
  const record = await h.cases.findCase(caseId)

  const token = buildTokenMap((record as NonNullable<typeof record>).evidence)
    .entries()
    .find((entry) => entry.value === CORRECTED_IBAN)?.token

  return submit(h, { caseId, proposal: resend({ creditorAccount: token ?? '' }), author: AGENT_AUTHOR })
}

describe('agent proposals carry tokens only', () => {
  describe('when the agent writes a raw value', () => {
    it.each([
      ['a raw name', { creditorName: 'Robert Smith' }],
      ['a raw IBAN', { creditorAccount: CORRECTED_IBAN }],
      ['a token with text around it', { creditorName: 'Robert [NAME:creditor]' }],
    ])('blocks %s, audits it and escalates the case', async (_name, params) => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)

      const result = await submit(h, { caseId, proposal: resend(params), author: AGENT_AUTHOR })

      expect(result).toMatchObject({ type: 'proposalBlocked' })
      expect((await h.cases.findCase(caseId))?.status).toBe(CaseStatus.Escalated)

      expect((await h.audit.listForCase(caseId)).at(-1)).toMatchObject({
        event: 'proposal_blocked',
        decision: AuditDecision.Blocked,
      })

      expect(await h.db.selectFrom('proposals').select('id').execute()).toStrictEqual([])
    })
  })

  describe('when rules or a reviewer write raw values', () => {
    it('stores a reviewer proposal with a raw name', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)

      await submit(h, {
        caseId,
        proposal: proposal({ action: 'escalate', params: { reason: 'x' } }),
        author: AGENT_AUTHOR,
      })

      const result = await submit(h, {
        caseId,
        proposal: resend({ creditorName: 'Robert Smith' }),
        author: { type: 'humanAuthor', displayName: 'Ana', role: Role.Ops },
      })

      expect(result).toMatchObject({ type: 'proposalStored' })
    })
  })
})

describe('a stored agent proposal whose tokens no longer resolve', () => {
  describe('when a reviewer approves it', () => {
    it('rejects the proposal, escalates the case and audits a blocked entry', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)
      const stored = await agentResendWithMessageToken(h, caseId)

      if (stored.type !== 'proposalStored') throw new Error('not stored')
      await addCustomerMessage(h, caseId, 'The message was replaced')

      const result = await h.gateway.approve({ caseId, proposalId: stored.proposalId, approver: ANA })

      expect(result).toMatchObject({ type: 'proposalInvalidated' })
      expect((await h.cases.findCase(caseId))?.status).toBe(CaseStatus.Escalated)

      const rows = await h.db.selectFrom('proposals').select('status').execute()

      expect(rows).toStrictEqual([{ status: ProposalStatus.Rejected }])

      expect((await h.audit.listForCase(caseId)).at(-1)).toMatchObject({
        actor: 'gateway',
        event: 'proposal_blocked',
        decision: AuditDecision.Blocked,
      })

      expect(await transactionsOf(h, LedgerReason.FixResendCorrected)).toStrictEqual([])
    })
  })

  describe('when a reviewer views it', () => {
    it('returns the invalidation instead of entries, and leaves the case for a decision to escalate', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)
      const stored = await agentResendWithMessageToken(h, caseId)

      if (stored.type !== 'proposalStored') throw new Error('not stored')
      await addCustomerMessage(h, caseId, 'The message was replaced')

      const statusBefore = (await h.cases.findCase(caseId))?.status
      const preview = await h.gateway.peek(stored.proposalId)

      expect(preview).toMatchObject({ type: 'proposalInvalidated' })
      expect((await h.cases.findCase(caseId))?.status).toBe(statusBefore)
    })
  })
})

describe('a stale case processor', () => {
  describe('when the case was reclaimed by another worker', () => {
    it('is refused and writes nothing', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)

      await h.db
        .updateTable('cases')
        .set({ lock_expires_at: new Date(0) })
        .execute()

      await h.cases.claimNext({ workerId: OTHER_WORKER, leaseMs: LEASE_MS })
      const auditBefore = await h.audit.listForCase(caseId)

      await expect(submit(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })).rejects.toBeInstanceOf(LeaseLostError)

      const record = await h.cases.findCase(caseId)

      expect([record?.status, record?.lockedBy]).toStrictEqual([CaseStatus.Processing, OTHER_WORKER])
      expect(await h.db.selectFrom('proposals').select('id').execute()).toStrictEqual([])
      expect(await h.audit.listForCase(caseId)).toStrictEqual(auditBefore)
    })

    it('is refused when its own lease has expired, and a blocked proposal changes nothing either', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)

      await h.db
        .updateTable('cases')
        .set({ lock_expires_at: new Date(0) })
        .execute()

      await expect(submit(h, { caseId, proposal: RETURN, author: AGENT_AUTHOR })).rejects.toBeInstanceOf(LeaseLostError)

      await expect(
        submit(h, { caseId, proposal: resend({ creditorName: 'Raw Name' }), author: AGENT_AUTHOR }),
      ).rejects.toBeInstanceOf(LeaseLostError)

      expect((await h.cases.findCase(caseId))?.status).toBe(CaseStatus.Processing)
    })
  })

  describe('when the request has no lease holder', () => {
    it('is refused for rules and the agent', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)

      await expect(h.gateway.submit({ caseId, proposal: RETURN, author: AGENT_AUTHOR })).rejects.toBeInstanceOf(
        ValidationError,
      )
    })
  })
})

describe('a failure after the ledger posted', () => {
  describe('when the payment is already resolved', () => {
    it('rolls back the posting, the statuses and the approval', async () => {
      const h = await createHarness()
      const { caseId, paymentId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.ClosedAccount })
      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })

      await h.db.updateTable('payments').set({ status: 'resolved' }).where('id', '=', paymentId).execute()

      await expect(h.gateway.approve({ caseId, proposalId, approver: ANA })).rejects.toBeInstanceOf(ConflictError)

      expect(await transactionsOf(h, LedgerReason.FixReturnToSender)).toStrictEqual([])
      expect((await h.cases.findCase(caseId))?.status).toBe(CaseStatus.NeedsReview)
      expect(await h.db.selectFrom('approvals').select('id').execute()).toStrictEqual([])

      expect(await h.db.selectFrom('proposals').select('status').execute()).toStrictEqual([
        { status: ProposalStatus.Open },
      ])
    })
  })

  describe('when the customer account is in another currency than the rail', () => {
    it('refuses the posting and changes nothing', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.ClosedAccount })
      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })

      await changeEvidence(h, caseId, (evidence) => ({
        ...evidence,
        debtorAccount: { ...evidence.debtorAccount, accountId: accountIdSchema.parse('acme_gmbh_usdc') },
      }))

      await expect(h.gateway.approve({ caseId, proposalId, approver: BEN })).rejects.toBeInstanceOf(ValidationError)

      expect(await transactionsOf(h, LedgerReason.FixReturnToSender)).toStrictEqual([])
      expect((await h.cases.findCase(caseId))?.status).toBe(CaseStatus.NeedsReview)
      expect(await previewEntries(h, proposalId)).toHaveLength(2)
    })
  })
})
