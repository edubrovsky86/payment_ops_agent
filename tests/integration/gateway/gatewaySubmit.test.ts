import { afterAll, describe, expect, it } from 'vitest'

import { buildTokenMap } from '../../../src/pseudonym'
import { ConflictError } from '../../../src/errors'
import { SAMPLE_SANCTIONS_LIST } from '../../../src/screening'
import { SepaReasonCode } from '../../../src/rails/reasonCodes'
import { AuditDecision } from '../../../src/types/auditDecision'
import { CaseStatus } from '../../../src/types/caseStatus'
import { ProposalStatus } from '../../../src/types/proposalStatus'
import {
  AGENT_AUTHOR,
  ANA,
  COMPLIANCE,
  CORRECTED_IBAN,
  RULES_AUTHOR,
  addCustomerMessage,
  createHarness,
  databases,
  humanAuthor,
  openClaimedCase,
  proposal,
} from './gatewayHarness'

import type { ProposalId } from '../../../src/types/entityIds'
import type { Harness } from './gatewayHarness'

afterAll(() => databases.dropAll())

const RETURN = proposal({ action: 'return_to_sender' })
const NOT_A_REAL_TOKEN = '[IBAN:nobody]'

async function statusOf(harness: Harness, caseId: string): Promise<string | undefined> {
  return (await harness.cases.findCase(caseId as never))?.status
}

async function proposalRows(harness: Harness): Promise<{ id: string; status: string; params: unknown }[]> {
  return harness.db.selectFrom('proposals').select(['id', 'status', 'params']).orderBy('created_at').execute()
}

describe('GatewayService.submit', () => {
  describe('when rules propose an acceptable fix on a processing case', () => {
    it('stores one open proposal, moves the case to needs_review and audits the decision', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.ClosedAccount })

      const result = await h.gateway.submit({ caseId, proposal: RETURN, author: RULES_AUTHOR })

      expect(result).toMatchObject({ type: 'proposalStored' })
      expect(await statusOf(h, caseId)).toBe(CaseStatus.NeedsReview)
      expect(await proposalRows(h)).toMatchObject([{ status: ProposalStatus.Open }])
      const audit = await h.audit.listForCase(caseId)
      expect(audit.at(-1)).toMatchObject({
        actor: 'rules',
        event: 'proposal_submitted',
        action: 'return_to_sender',
        decision: AuditDecision.Allowed,
        reason: 'Within limit. Approvals required: 1',
      })
    })
  })

  describe('when the agent proposes with tokens', () => {
    it('stores the tokens, not the real values, and the dry run shows the real posting', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)
      await addCustomerMessage(h, caseId, `Please use ${CORRECTED_IBAN} instead`)
      const evidence = (await h.cases.findCase(caseId))?.evidence
      if (!evidence) throw new Error('missing evidence')
      const token = buildTokenMap(evidence)
        .entries()
        .find((entry) => entry.value === CORRECTED_IBAN)?.token
      const resend = proposal({ action: 'resend_corrected', params: { creditorAccount: token } })

      const result = await h.gateway.submit({ caseId, proposal: resend, author: AGENT_AUTHOR })

      expect(result).toMatchObject({ type: 'proposalStored' })
      expect(await proposalRows(h)).toMatchObject([{ params: { creditorAccount: token } }])
      const row = await h.db.selectFrom('proposals').select(['model', 'prompt_version', 'author']).executeTakeFirst()
      expect(row).toStrictEqual({ model: 'mock-model', prompt_version: 'v1', author: 'agent' })
      const { proposalId } = result as { proposalId: ProposalId }
      const preview = await h.gateway.preview(proposalId)
      expect(preview.entries.map((entry) => [entry.accountId, entry.amount])).toStrictEqual([
        ['suspense_sepa', -10_000n],
        ['holds_sepa', 10_000n],
      ])
    })
  })

  describe('when the agent proposes an unknown token', () => {
    it('blocks the proposal, audits it and escalates the case', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)
      const resend = proposal({ action: 'resend_corrected', params: { creditorAccount: NOT_A_REAL_TOKEN } })

      const result = await h.gateway.submit({ caseId, proposal: resend, author: AGENT_AUTHOR })

      expect(result).toStrictEqual({ type: 'proposalBlocked', reason: `Unknown token ${NOT_A_REAL_TOKEN}` })
      expect(await statusOf(h, caseId)).toBe(CaseStatus.Escalated)
      expect(await proposalRows(h)).toStrictEqual([])
      expect((await h.audit.listForCase(caseId)).at(-1)).toMatchObject({
        event: 'proposal_blocked',
        decision: AuditDecision.Blocked,
      })
    })

    it('blocks a token in a parameter that takes none', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)
      const info = proposal({ action: 'request_info', params: { message: 'Send to [IBAN:creditor]' } })

      const result = await h.gateway.submit({ caseId, proposal: info, author: AGENT_AUTHOR })

      expect(result).toMatchObject({ type: 'proposalBlocked' })
      expect(await statusOf(h, caseId)).toBe(CaseStatus.Escalated)
    })
  })

  describe('when policy blocks the proposal', () => {
    it('audits the reason and escalates the case', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { amountMajor: 100_001n })

      const result = await h.gateway.submit({ caseId, proposal: RETURN, author: AGENT_AUTHOR })

      expect(result).toStrictEqual({ type: 'proposalBlocked', reason: 'return_to_sender is limited to 100000 EUR' })
      expect(await statusOf(h, caseId)).toBe(CaseStatus.Escalated)
      expect((await h.audit.listForCase(caseId)).at(-1)).toMatchObject({
        actor: 'agent',
        event: 'proposal_blocked',
        decision: AuditDecision.Blocked,
        reason: 'return_to_sender is limited to 100000 EUR',
      })
    })
  })

  describe('when the agent proposes escalate', () => {
    it('moves the case to escalated without storing a proposal or asking for approval', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)
      const escalate = proposal({ action: 'escalate', params: { reason: 'Cannot tell which account is right' } })

      const result = await h.gateway.submit({ caseId, proposal: escalate, author: AGENT_AUTHOR })

      expect(result).toStrictEqual({ type: 'caseEscalatedByProposal', reason: 'Cannot tell which account is right' })
      expect(await statusOf(h, caseId)).toBe(CaseStatus.Escalated)
      expect(await proposalRows(h)).toStrictEqual([])
    })
  })

  describe('when a reviewer edits an open proposal', () => {
    it('supersedes the open one and keeps one open proposal', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.ClosedAccount })
      const first = await h.gateway.submit({ caseId, proposal: RETURN, author: RULES_AUTHOR })
      const info = proposal({ action: 'request_info', params: { message: 'Which invoice?' } })

      const edit = await h.gateway.submit({ caseId, proposal: info, author: humanAuthor(ANA) })

      expect([first.type, edit.type]).toStrictEqual(['proposalStored', 'proposalStored'])
      expect((await proposalRows(h)).map((row) => row.status)).toStrictEqual([
        ProposalStatus.Superseded,
        ProposalStatus.Open,
      ])
      expect(await statusOf(h, caseId)).toBe(CaseStatus.NeedsReview)
    })
  })

  describe('when a reviewer fixes an escalated case', () => {
    it('stores a human proposal and moves the case back to needs_review', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)
      const escalate = proposal({ action: 'escalate', params: { reason: 'Unclear' } })
      await h.gateway.submit({ caseId, proposal: escalate, author: AGENT_AUTHOR })

      const result = await h.gateway.submit({ caseId, proposal: RETURN, author: humanAuthor(ANA) })

      expect(result).toMatchObject({ type: 'proposalStored' })
      expect(await statusOf(h, caseId)).toBe(CaseStatus.NeedsReview)
    })

    it('keeps the case escalated when the human proposal is blocked', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { amountMajor: 100_001n })
      await h.gateway.submit({ caseId, proposal: RETURN, author: AGENT_AUTHOR })

      const result = await h.gateway.submit({ caseId, proposal: RETURN, author: humanAuthor(ANA) })

      expect(result).toMatchObject({ type: 'proposalBlocked' })
      expect(await statusOf(h, caseId)).toBe(CaseStatus.Escalated)
    })

    it('lets only a compliance reviewer propose on a compliance case', async () => {
      const h = await createHarness()
      const creditorName = SAMPLE_SANCTIONS_LIST[0]?.name ?? ''
      const { caseId } = await openClaimedCase(h, { creditorName })

      const byOps = await h.gateway.submit({ caseId, proposal: RETURN, author: humanAuthor(ANA) })
      const byCompliance = await h.gateway.submit({ caseId, proposal: RETURN, author: humanAuthor(COMPLIANCE) })

      expect([byOps.type, byCompliance.type]).toStrictEqual(['proposalBlocked', 'proposalStored'])
      expect(await statusOf(h, caseId)).toBe(CaseStatus.NeedsReview)
    })
  })

  describe('when the case cannot take a proposal', () => {
    it('refuses an agent proposal on a case that is not processing', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)
      await h.gateway.submit({ caseId, proposal: RETURN, author: AGENT_AUTHOR })

      await expect(h.gateway.submit({ caseId, proposal: RETURN, author: AGENT_AUTHOR })).rejects.toBeInstanceOf(
        ConflictError,
      )
    })
  })
})
