import { afterAll, describe, expect, it } from 'vitest'

import { buildTokenMap } from '../../../src/pseudonym'
import { LeaseLostError, ValidationError } from '../../../contract/errors/app.errors'
import { OutdatedEditError } from '../../../src/gateway/proposals/openProposal.errors'
import { SAMPLE_SANCTIONS_LIST } from '../../../src/screening/sanctionsList.consts'
import { SepaReasonCode } from '../../../contract/rails/reasonCodes'
import { AuditDecision, CaseStatus } from '../../../contract/cases/case.enums'
import { ProposalStatus } from '../../../contract/gateway/proposal.types'
import {
  AGENT_AUTHOR,
  ANA,
  BEN,
  COMPLIANCE,
  CORRECTED_IBAN,
  RULES_AUTHOR,
  addCustomerMessage,
  balanceOf,
  createHarness,
  databases,
  previewEntries,
  submit,
  humanAuthor,
  openClaimedCase,
  proposal,
} from './gatewayHarness'

import type { ProposalId } from '../../../contract/ids/entityIds.types'
import type { Harness } from './gatewayHarness'

afterAll(() => databases.dropAll())

const RETURN = proposal({ action: 'return_to_sender' })
const INFO = proposal({ action: 'request_info', params: { message: 'Please send the contract.' } })
const NOT_A_REAL_TOKEN = '[IBAN:nobody]'

async function statusOf(harness: Harness, caseId: string): Promise<string | undefined> {
  return (await harness.cases.findCase(caseId as never))?.status
}

async function tokenOf(harness: Harness, caseId: string, value: string): Promise<string | undefined> {
  const evidence = (await harness.cases.findCase(caseId as never))?.evidence

  if (!evidence) throw new Error('missing evidence')

  return buildTokenMap(evidence)
    .entries()
    .find((entry) => entry.value === value)?.token
}

async function proposalRows(harness: Harness): Promise<{ id: string; status: string; params: unknown }[]> {
  return harness.db.selectFrom('proposals').select(['id', 'status', 'params']).orderBy('created_at').execute()
}

describe('GatewayService.submit', () => {
  describe('when rules propose an acceptable fix on a processing case', () => {
    it('stores one open proposal, moves the case to needs_review and audits the decision', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.ClosedAccount })

      const result = await submit(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })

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

      const result = await submit(h, { caseId, proposal: resend, author: AGENT_AUTHOR })

      expect(result).toMatchObject({ type: 'proposalStored' })
      expect(await proposalRows(h)).toMatchObject([{ params: { creditorAccount: token } }])

      const row = await h.db.selectFrom('proposals').select(['model', 'prompt_version', 'author']).executeTakeFirst()

      expect(row).toStrictEqual({ model: 'mock-model', prompt_version: 'v1', author: 'agent' })

      const { proposalId } = result as { proposalId: ProposalId }
      const previewed = await previewEntries(h, proposalId)

      expect(previewed.map((entry) => [entry.accountId, entry.amount])).toStrictEqual([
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

      const result = await submit(h, { caseId, proposal: resend, author: AGENT_AUTHOR })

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

      const result = await submit(h, { caseId, proposal: info, author: AGENT_AUTHOR })

      expect(result).toMatchObject({ type: 'proposalBlocked' })
      expect(await statusOf(h, caseId)).toBe(CaseStatus.Escalated)
    })
  })

  describe('when policy blocks the proposal', () => {
    it('audits the reason and escalates the case', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { amountMajor: 100_001n })

      const result = await submit(h, { caseId, proposal: RETURN, author: AGENT_AUTHOR })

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

      const result = await submit(h, { caseId, proposal: escalate, author: AGENT_AUTHOR })

      expect(result).toStrictEqual({ type: 'caseEscalatedByProposal', reason: 'Cannot tell which account is right' })
      expect(await statusOf(h, caseId)).toBe(CaseStatus.Escalated)
      expect(await proposalRows(h)).toStrictEqual([])
    })
  })

  describe('when a reviewer edits an open proposal', () => {
    it('supersedes the open one and keeps one open proposal', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.ClosedAccount })
      const first = await submit(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })
      const info = proposal({ action: 'request_info', params: { message: 'Which invoice?' } })

      const edit = await submit(h, { caseId, proposal: info, author: humanAuthor(ANA) })

      expect([first.type, edit.type]).toStrictEqual(['proposalStored', 'proposalStored'])

      expect((await proposalRows(h)).map((row) => row.status)).toStrictEqual([
        ProposalStatus.Superseded,
        ProposalStatus.Open,
      ])

      expect(await statusOf(h, caseId)).toBe(CaseStatus.NeedsReview)
    })

    it('refuses an edit of a proposal someone else replaced meanwhile, and writes nothing', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.ClosedAccount })
      const first = await submit(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })

      if (first.type !== 'proposalStored') throw new Error('not stored')
      await submit(h, { caseId, proposal: INFO, author: humanAuthor(ANA), replacesProposalId: first.proposalId })
      const rowsBefore = await proposalRows(h)
      const auditBefore = await h.audit.listForCase(caseId)

      const stale = submit(h, {
        caseId,
        proposal: RETURN,
        author: humanAuthor(BEN),
        replacesProposalId: first.proposalId,
      })

      await expect(stale).rejects.toBeInstanceOf(OutdatedEditError)
      expect([await proposalRows(h), await h.audit.listForCase(caseId)]).toStrictEqual([rowsBefore, auditBefore])
    })

    it('stores one of two edits racing from the same proposal and refuses the other', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.ClosedAccount })
      const first = await submit(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })

      if (first.type !== 'proposalStored') throw new Error('not stored')
      const seen = { caseId, replacesProposalId: first.proposalId }

      const results = await Promise.allSettled([
        submit(h, { ...seen, proposal: INFO, author: humanAuthor(ANA) }),
        submit(h, { ...seen, proposal: RETURN, author: humanAuthor(BEN) }),
      ])

      expect({
        stored: results.filter((r) => r.status === 'fulfilled').length,
        refused: results.filter((r) => r.status === 'rejected' && r.reason instanceof OutdatedEditError).length,
        open: (await proposalRows(h)).filter((row) => row.status === ProposalStatus.Open).length,
      }).toStrictEqual({ stored: 1, refused: 1, open: 1 })
    })

    it('refuses a fix for an escalated case once someone else proposed one meanwhile', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)

      await submit(h, {
        caseId,
        proposal: proposal({ action: 'escalate', params: { reason: 'Unclear' } }),
        author: AGENT_AUTHOR,
      })
      await submit(h, { caseId, proposal: INFO, author: humanAuthor(ANA), replacesProposalId: null })
      const rowsBefore = await proposalRows(h)

      const late = submit(h, { caseId, proposal: RETURN, author: humanAuthor(BEN), replacesProposalId: null })

      await expect(late).rejects.toBeInstanceOf(OutdatedEditError)
      expect(await proposalRows(h)).toStrictEqual(rowsBefore)
    })

    it('refuses a reviewer proposal that does not say which proposal it replaces', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.ClosedAccount })

      await submit(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })

      await expect(h.gateway.submit({ caseId, proposal: INFO, author: humanAuthor(ANA) })).rejects.toBeInstanceOf(
        ValidationError,
      )
    })
  })

  describe('when a reviewer fixes an escalated case', () => {
    it('stores a human proposal and moves the case back to needs_review', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)
      const escalate = proposal({ action: 'escalate', params: { reason: 'Unclear' } })

      await submit(h, { caseId, proposal: escalate, author: AGENT_AUTHOR })

      const result = await submit(h, { caseId, proposal: RETURN, author: humanAuthor(ANA) })

      expect(result).toMatchObject({ type: 'proposalStored' })
      expect(await statusOf(h, caseId)).toBe(CaseStatus.NeedsReview)
    })

    it('keeps the case escalated when the human proposal is blocked', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { amountMajor: 100_001n })

      await submit(h, { caseId, proposal: RETURN, author: AGENT_AUTHOR })

      const result = await submit(h, { caseId, proposal: RETURN, author: humanAuthor(ANA) })

      expect(result).toMatchObject({ type: 'proposalBlocked' })
      expect(await statusOf(h, caseId)).toBe(CaseStatus.Escalated)
    })

    it('lets only a compliance reviewer propose on a compliance case', async () => {
      const h = await createHarness()
      const creditorName = SAMPLE_SANCTIONS_LIST[0]?.name ?? ''
      const { caseId } = await openClaimedCase(h, { creditorName })

      const byOps = await submit(h, { caseId, proposal: RETURN, author: humanAuthor(ANA) })
      const byCompliance = await submit(h, { caseId, proposal: RETURN, author: humanAuthor(COMPLIANCE) })

      expect([byOps.type, byCompliance.type]).toStrictEqual(['proposalBlocked', 'proposalStored'])
      expect(await statusOf(h, caseId)).toBe(CaseStatus.NeedsReview)
    })
  })

  describe('when a sanctions match holds its funds', () => {
    it('blocks a request for information or a resend, audits each block, and keeps the money in suspense', async () => {
      const h = await createHarness()
      const creditorName = SAMPLE_SANCTIONS_LIST[0]?.name ?? ''
      const { caseId, amount } = await openClaimedCase(h, { creditorName })
      const resend = proposal({ action: 'resend_corrected', params: { creditorName: 'Hans Becker' } })

      const asked = await submit(h, { caseId, proposal: INFO, author: humanAuthor(COMPLIANCE) })
      const resent = await submit(h, { caseId, proposal: resend, author: humanAuthor(COMPLIANCE) })

      const held = 'is not allowed on a sanctions match: the funds are held, and only a cleared match is returned'

      expect([asked, resent]).toStrictEqual([
        { type: 'proposalBlocked', reason: `request_info ${held}` },
        { type: 'proposalBlocked', reason: `resend_corrected ${held}` },
      ])

      expect(
        (await h.audit.listForCase(caseId)).filter((entry) => entry.event === 'proposal_blocked').map((e) => e.action),
      ).toStrictEqual(['request_info', 'resend_corrected'])

      expect({ status: await statusOf(h, caseId), suspense: await balanceOf(h, 'suspense_sepa') }).toStrictEqual({
        status: CaseStatus.Escalated,
        suspense: amount,
      })
    })
  })

  describe('when a regulatory compliance case (RR04) gets a proposal', () => {
    it('takes a return or a request for information from compliance, and blocks a resend', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.RegulatoryReason })
      const resend = proposal({ action: 'resend_corrected', params: { creditorName: 'Hans Becker GmbH' } })

      const returned = await submit(h, { caseId, proposal: RETURN, author: humanAuthor(COMPLIANCE) })
      const asked = await submit(h, { caseId, proposal: INFO, author: humanAuthor(COMPLIANCE) })
      const resent = await submit(h, { caseId, proposal: resend, author: humanAuthor(COMPLIANCE) })

      expect([returned.type, asked.type, resent]).toStrictEqual([
        'proposalStored',
        'proposalStored',
        { type: 'proposalBlocked', reason: 'resend_corrected is not allowed on route compliance' },
      ])
    })
  })

  describe('when a resend would pay a listed name', () => {
    const reason = "Sanctions screening matched the resend's creditor: the case is held for compliance"

    it('blocks a reviewer edit, audits it, supersedes the open proposal and moves the case to compliance', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)

      await submit(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })
      const resend = proposal({ action: 'resend_corrected', params: { creditorName: 'Viktor Morozoff' } })

      const result = await submit(h, { caseId, proposal: resend, author: humanAuthor(ANA) })
      const record = await h.cases.findCase(caseId)

      expect(result).toStrictEqual({ type: 'proposalBlocked', reason })

      expect({
        open: (await proposalRows(h)).filter((row) => row.status === 'open'),
        status: record?.status,
        route: record?.route,
        evidence: [record?.evidence.route, record?.evidence.sanctionsHold],
      }).toStrictEqual({
        open: [],
        status: CaseStatus.Escalated,
        route: 'compliance',
        evidence: ['compliance', true],
      })

      expect((await h.audit.listForCase(caseId)).at(-1)).toMatchObject({
        actor: 'Ana',
        event: 'proposal_blocked',
        action: 'resend_corrected',
        decision: AuditDecision.Blocked,
        reason,
      })

      const info = await submit(h, { caseId, proposal: INFO, author: humanAuthor(COMPLIANCE) })
      const release = await submit(h, { caseId, proposal: RETURN, author: humanAuthor(COMPLIANCE) })

      expect([info.type, release.type]).toStrictEqual(['proposalBlocked', 'proposalStored'])
    })

    it('blocks an agent resend to a listed wallet address taken from the customer message, and holds the case', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { stablecoin: true })
      const listedWallet = SAMPLE_SANCTIONS_LIST.flatMap((entry) => entry.walletAddresses)[0] ?? ''

      await addCustomerMessage(h, caseId, `Please send it to ${listedWallet} instead`)
      const token = await tokenOf(h, caseId, listedWallet)
      const resend = proposal({ action: 'resend_corrected', params: { creditorAccount: token } })

      const result = await submit(h, { caseId, proposal: resend, author: AGENT_AUTHOR })
      const record = await h.cases.findCase(caseId)

      expect(result).toStrictEqual({ type: 'proposalBlocked', reason })
      expect([record?.status, record?.route]).toStrictEqual([CaseStatus.Escalated, 'compliance'])
    })
  })

  describe('when the case cannot take a proposal', () => {
    it('refuses an agent proposal on a case that moved on as a lost lease, not a wrong status', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)

      await submit(h, { caseId, proposal: RETURN, author: AGENT_AUTHOR })

      await expect(submit(h, { caseId, proposal: RETURN, author: AGENT_AUTHOR })).rejects.toBeInstanceOf(LeaseLostError)
    })
  })
})
