import { afterAll, describe, expect, it } from 'vitest'

import { ConflictError, NotFoundError, ValidationError } from '../../../contract/errors/app.errors'
import { ProposalChangedError } from '../../../src/gateway/proposals/open-proposal.errors'
import { buildTokenMap } from '../../../src/pseudonym/build-token-map'
import { SAMPLE_SANCTIONS_LIST } from '../../../src/screening/sanctions-list.consts'
import { SepaReasonCode } from '../../../contract/rails/reason-codes'
import { AuditDecision, CaseStatus } from '../../../contract/cases/case-enums.consts'
import { LedgerReason } from '../../../contract/ledger/ledger-enums.consts'
import { PaymentStatus } from '../../../contract/payments/payment.types'
import { ProposalStatus } from '../../../contract/gateway/proposal.types'
import { Role } from '../../../contract/auth/session.types'
import {
  AGENT_AUTHOR,
  ANA,
  BEN,
  COMPLIANCE,
  CORRECTED_IBAN,
  CY,
  RULES_AUTHOR,
  addCustomerMessage,
  balanceOf,
  createHarness,
  databases,
  previewEntries,
  escalateCase,
  humanAuthor,
  openClaimedCase,
  proposal,
  reviewer,
  submitStored,
  transactionsOf,
} from './gateway-harness'

import { proposalIdSchema } from '../../../contract/ids/entity-ids.types'

import type { CaseId, ProposalId } from '../../../contract/ids/entity-ids.types'
import type { Harness } from './gateway-harness'

afterAll(() => databases.dropAll())

const RETURN = proposal({ action: 'return_to_sender' })
const INFO = proposal({ action: 'request_info', params: { message: 'Please send the contract.' } })
const DUAL_APPROVAL_MAJOR = 10_000n
const AMOUNT = 10_000n
const NEGATIVE_AMOUNT = -10_000n

async function caseStatus(harness: Harness, caseId: CaseId): Promise<string | undefined> {
  return (await harness.cases.findCase(caseId))?.status
}

async function paymentStatus(harness: Harness, paymentId: string): Promise<string | undefined> {
  const row = await harness.db.selectFrom('payments').select('status').where('id', '=', paymentId).executeTakeFirst()

  return row?.status
}

/**
 * Stores an open human resend to `creditorName` straight in the database, as one stored before screening covered
 * resends (or before the name was listed) would be, and moves the case to `needs_review`.
 */
async function storeOpenResendUnscreened(harness: Harness, caseId: CaseId, creditorName: string): Promise<ProposalId> {
  const id = proposalIdSchema.parse(`proposal-${caseId}`)

  await harness.db
    .insertInto('proposals')
    .values({
      id,
      case_id: caseId,
      source: 'human',
      status: ProposalStatus.Open,
      action: 'resend_corrected',
      params: { creditorName },
      confidence: 'high',
      reasoning: 'The customer gave a new beneficiary',
      author: ANA.name,
    })
    .execute()

  await harness.db
    .updateTable('cases')
    .set({ status: CaseStatus.NeedsReview, locked_by: null, lock_expires_at: null })
    .where('id', '=', caseId)
    .execute()

  return id
}

async function ledgerTransactionCount(harness: Harness): Promise<number> {
  return (await harness.ledger.listTransactions({ limit: 1_000 })).length
}

/** What a decision can change: ledger, approvals, proposals, the case and its audit trail. */
async function snapshotOf(harness: Harness, caseId: CaseId): Promise<unknown> {
  return {
    transactions: await ledgerTransactionCount(harness),
    approvals: await harness.db
      .selectFrom('approvals')
      .select(['proposal_id', 'reviewer', 'decision', 'note'])
      .execute(),
    proposals: await harness.db.selectFrom('proposals').select(['id', 'status']).orderBy('id').execute(),
    caseStatus: await caseStatus(harness, caseId),
    audit: await harness.audit.listForCase(caseId),
  }
}

describe('GatewayService.approve', () => {
  describe('when one approval is enough', () => {
    it('posts exactly the previewed entries, resolves the payment and closes the case in one step', async () => {
      const h = await createHarness()
      const { caseId, paymentId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.ClosedAccount })
      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })
      const previewed = await previewEntries(h, proposalId)

      const result = await h.gateway.approve({ caseId, proposalId, approver: ANA })

      const [posted] = await transactionsOf(h, LedgerReason.FixReturnToSender)

      expect(result).toStrictEqual({
        type: 'proposalExecuted',
        action: 'return_to_sender',
        caseStatus: CaseStatus.Closed,
        transactionId: posted?.id,
      })

      expect(posted?.entries).toStrictEqual(previewed)
      expect(posted?.idempotencyKey).toBe(`proposal:${proposalId}:post`)
      expect(posted?.reference).toStrictEqual({ paymentId, caseId })
      expect(await caseStatus(h, caseId)).toBe(CaseStatus.Closed)
      expect(await paymentStatus(h, paymentId)).toBe(PaymentStatus.Resolved)
      expect(await balanceOf(h, 'suspense_sepa')).toBe(0n)
      expect(await balanceOf(h, 'acme_gmbh_eur')).toBe(0n)

      const proposals = await h.db.selectFrom('proposals').select('status').execute()

      expect(proposals).toStrictEqual([{ status: ProposalStatus.Approved }])

      expect((await h.audit.listForCase(caseId)).at(-1)).toMatchObject({
        actor: 'Ana',
        event: 'proposal_executed',
        decision: AuditDecision.Allowed,
        reference: posted?.id,
      })
    })

    it('answers the same reviewer again as a replay, refuses another, and posts nothing more', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.ClosedAccount })
      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })

      await h.gateway.approve({ caseId, proposalId, approver: ANA })
      const before = await snapshotOf(h, caseId)

      expect(await h.gateway.approve({ caseId, proposalId, approver: ANA })).toStrictEqual({
        type: 'decisionReplayed',
      })
      await expect(h.gateway.approve({ caseId, proposalId, approver: BEN })).rejects.toBeInstanceOf(
        ProposalChangedError,
      )

      expect(await snapshotOf(h, caseId)).toStrictEqual(before)
    })
  })

  describe('when two approvals are required', () => {
    it('records the first, refuses the same reviewer again and executes on a second reviewer', async () => {
      const h = await createHarness()

      const { caseId } = await openClaimedCase(h, {
        reasonCode: SepaReasonCode.ClosedAccount,
        amountMajor: DUAL_APPROVAL_MAJOR,
      })

      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })

      const first = await h.gateway.approve({ caseId, proposalId, approver: ANA })
      const afterFirst = await snapshotOf(h, caseId)
      const replay = await h.gateway.approve({ caseId, proposalId, approver: ANA, note: 'retry' })

      expect({ replay, after: await snapshotOf(h, caseId) }).toStrictEqual({
        replay: { type: 'decisionReplayed' },
        after: afterFirst,
      })

      const stateAfterFirst = [
        await caseStatus(h, caseId),
        (await transactionsOf(h, LedgerReason.FixReturnToSender)).length,
      ]

      const second = await h.gateway.approve({ caseId, proposalId, approver: BEN })

      expect(first).toStrictEqual({ type: 'approvalRecorded', approvals: 1, approvalsRequired: 2 })
      expect(stateAfterFirst).toStrictEqual([CaseStatus.NeedsReview, 0])
      expect(second).toMatchObject({ type: 'proposalExecuted', caseStatus: CaseStatus.Closed })
      expect(await balanceOf(h, 'suspense_sepa')).toBe(0n)
    })

    it('counts one reviewer once, however the name is spelled', async () => {
      const h = await createHarness()

      const { caseId } = await openClaimedCase(h, {
        reasonCode: SepaReasonCode.ClosedAccount,
        amountMajor: DUAL_APPROVAL_MAJOR,
      })

      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })
      const respelled = { ...ANA, name: ` ${ANA.name.toUpperCase()} ` }

      await h.gateway.approve({ caseId, proposalId, approver: ANA })

      const afterFirst = await snapshotOf(h, caseId)
      const again = await h.gateway.approve({ caseId, proposalId, approver: respelled })
      const reject = h.gateway.reject({ caseId, proposalId, reviewer: respelled, note: 'changed my mind' })

      await expect(reject).rejects.toThrow(ConflictError)

      expect({ again, after: await snapshotOf(h, caseId) }).toStrictEqual({
        again: { type: 'decisionReplayed' },
        after: afterFirst,
      })
      expect((await transactionsOf(h, LedgerReason.FixReturnToSender)).length).toBe(0)
    })
  })

  describe('when the reviewer wrote the proposal', () => {
    it('refuses the author, audits the refusal and lets another reviewer approve', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)

      await escalateCase(h, caseId)
      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: humanAuthor(ANA) })

      const refused = await h.gateway.approve({ caseId, proposalId, approver: ANA })
      const approved = await h.gateway.approve({ caseId, proposalId, approver: BEN })

      expect(refused).toStrictEqual({
        type: 'approvalRefused',
        code: 'author_cannot_approve',
        reason: 'The author of a proposal cannot approve it',
      })

      expect(approved).toMatchObject({ type: 'proposalExecuted' })

      const blocked = (await h.audit.listForCase(caseId)).filter((entry) => entry.event === 'approval_blocked')

      expect(blocked).toMatchObject([{ actor: 'Ana', decision: AuditDecision.Blocked }])
    })
  })

  describe('when a regulatory compliance case (RR04) gets a request for information', () => {
    it('lets only a compliance reviewer approve, and the funds stay in suspense', async () => {
      const h = await createHarness()
      const { caseId, amount } = await openClaimedCase(h, { reasonCode: SepaReasonCode.RegulatoryReason })
      const proposalId = await submitStored(h, { caseId, proposal: INFO, author: humanAuthor(COMPLIANCE) })

      const byOps = await h.gateway.approve({ caseId, proposalId, approver: ANA })
      const byCompliance = await h.gateway.approve({ caseId, proposalId, approver: reviewer('Eve', Role.Compliance) })

      expect(byOps).toMatchObject({ type: 'approvalRefused', code: 'role_not_permitted' })
      expect(byCompliance).toStrictEqual({
        type: 'proposalExecuted',
        action: 'request_info',
        caseStatus: CaseStatus.AwaitingInfo,
      })
      expect(await balanceOf(h, 'suspense_sepa')).toBe(amount)
    })

    it('returns the funds with one compliance approval', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.RegulatoryReason })
      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: humanAuthor(COMPLIANCE) })

      const result = await h.gateway.approve({ caseId, proposalId, approver: reviewer('Eve', Role.Compliance) })

      expect(result).toMatchObject({ type: 'proposalExecuted', caseStatus: CaseStatus.Closed })
      expect(await balanceOf(h, 'suspense_sepa')).toBe(0n)
    })
  })

  describe('when compliance releases the funds of a cleared sanctions match', () => {
    it('needs two compliance approvals, each with a note, before the return posts', async () => {
      const h = await createHarness()
      const creditorName = SAMPLE_SANCTIONS_LIST[0]?.name ?? ''
      const { caseId, amount } = await openClaimedCase(h, { creditorName })
      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: humanAuthor(COMPLIANCE) })
      const eve = reviewer('Eve', Role.Compliance)
      const fay = reviewer('Fay', Role.Compliance)
      const note = 'False positive: different date of birth'

      const byOps = await h.gateway.approve({ caseId, proposalId, approver: ANA, note })

      await expect(h.gateway.approve({ caseId, proposalId, approver: eve, note: '  ' })).rejects.toBeInstanceOf(
        ValidationError,
      )
      const suspenseBefore = await balanceOf(h, 'suspense_sepa')
      const first = await h.gateway.approve({ caseId, proposalId, approver: eve, note })
      const second = await h.gateway.approve({ caseId, proposalId, approver: fay, note })

      expect([byOps, first, second]).toMatchObject([
        { type: 'approvalRefused', code: 'role_not_permitted' },
        { type: 'approvalRecorded', approvals: 1, approvalsRequired: 2 },
        { type: 'proposalExecuted', action: 'return_to_sender', caseStatus: CaseStatus.Closed },
      ])
      expect([suspenseBefore, await balanceOf(h, 'suspense_sepa')]).toStrictEqual([amount, 0n])
    })
  })

  describe('when an open resend would pay a listed name', () => {
    it('invalidates it instead of approving: audited, case held for compliance, nothing posted or created', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)
      const proposalId = await storeOpenResendUnscreened(h, caseId, 'Viktor Morozoff')

      const result = await h.gateway.approve({ caseId, proposalId, approver: BEN })

      const reason = "Sanctions screening matched the resend's creditor: the case is held for compliance"

      expect(result).toStrictEqual({ type: 'proposalInvalidated', reason })

      expect((await h.audit.listForCase(caseId)).at(-1)).toMatchObject({
        actor: 'gateway',
        event: 'proposal_blocked',
        action: 'resend_corrected',
        decision: AuditDecision.Blocked,
        reason,
      })

      expect({
        caseStatus: await caseStatus(h, caseId),
        route: (await h.cases.findCase(caseId))?.route,
        proposal: (await h.db.selectFrom('proposals').select('status').executeTakeFirst())?.status,
        approvals: await h.db.selectFrom('approvals').select('id').execute(),
        posted: await transactionsOf(h, LedgerReason.FixResendCorrected),
        resends: h.resendPayments.requests,
        suspense: await balanceOf(h, 'suspense_sepa'),
      }).toStrictEqual({
        caseStatus: CaseStatus.Escalated,
        route: 'compliance',
        proposal: ProposalStatus.Rejected,
        approvals: [],
        posted: [],
        resends: [],
        suspense: AMOUNT,
      })
    })
  })

  describe('when the fix is request_info', () => {
    it('moves the case to awaiting_info and posts nothing', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)
      const info = proposal({ action: 'request_info', params: { message: 'Which invoice is this?' } })
      const proposalId = await submitStored(h, { caseId, proposal: info, author: AGENT_AUTHOR })
      const before = await ledgerTransactionCount(h)

      const result = await h.gateway.approve({ caseId, proposalId, approver: ANA })

      expect(result).toStrictEqual({
        type: 'proposalExecuted',
        action: 'request_info',
        caseStatus: CaseStatus.AwaitingInfo,
      })

      expect(await ledgerTransactionCount(h)).toBe(before)
      expect(await balanceOf(h, 'suspense_sepa')).toBe(AMOUNT)
    })
  })

  describe('when the fix is resend_corrected', () => {
    it('creates the payment with the real details, posts suspense to holds once and resolves the original', async () => {
      const h = await createHarness()
      const { caseId, paymentId } = await openClaimedCase(h)

      await addCustomerMessage(h, caseId, `Please use ${CORRECTED_IBAN} instead`)
      const evidence = (await h.cases.findCase(caseId))?.evidence

      if (!evidence) throw new Error('missing evidence')

      const token = buildTokenMap(evidence)
        .entries()
        .find((entry) => entry.value === CORRECTED_IBAN)?.token

      const resend = proposal({ action: 'resend_corrected', params: { creditorAccount: token } })
      const proposalId = await submitStored(h, { caseId, proposal: resend, author: AGENT_AUTHOR })
      const previewed = await previewEntries(h, proposalId)

      const first = await h.gateway.approve({ caseId, proposalId, approver: ANA })
      const second = await h.gateway.approve({ caseId, proposalId, approver: BEN })

      expect(first).toStrictEqual({ type: 'approvalRecorded', approvals: 1, approvalsRequired: 2 })

      const [posted] = await transactionsOf(h, LedgerReason.FixResendCorrected)

      expect(second).toStrictEqual({
        type: 'proposalExecuted',
        action: 'resend_corrected',
        caseStatus: CaseStatus.Closed,
        transactionId: posted?.id,
        resentPaymentId: posted?.reference.paymentId,
      })

      expect(posted?.entries).toStrictEqual(previewed)

      const created = await h.db
        .selectFrom('payments')
        .select(['id', 'status', 'resends_payment_id', 'creditor_name', 'creditor_account', 'amount'])
        .where('id', '=', posted?.reference.paymentId ?? '')
        .executeTakeFirst()

      expect(created).toStrictEqual({
        id: posted?.reference.paymentId,
        status: PaymentStatus.Created,
        resends_payment_id: paymentId,
        creditor_name: 'Hans Becker',
        creditor_account: CORRECTED_IBAN,
        amount: AMOUNT,
      })

      expect(await paymentStatus(h, paymentId)).toBe(PaymentStatus.Resolved)
      expect([await balanceOf(h, 'suspense_sepa'), await balanceOf(h, 'holds_sepa')]).toStrictEqual([0n, AMOUNT])
      expect(h.resendPayments.requests).toHaveLength(1)
      expect(posted?.entries.map((entry) => entry.amount)).toStrictEqual([NEGATIVE_AMOUNT, AMOUNT])
    })

    it('rolls everything back when creating the payment fails, so the reviewer can try again', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)
      const resend = proposal({ action: 'resend_corrected', params: { creditorName: '[NAME:creditor]' } })
      const proposalId = await submitStored(h, { caseId, proposal: resend, author: AGENT_AUTHOR })

      await h.gateway.approve({ caseId, proposalId, approver: ANA })
      h.resendPayments.failWith = new Error('payments down')

      await expect(h.gateway.approve({ caseId, proposalId, approver: BEN })).rejects.toThrow('payments down')

      expect(await caseStatus(h, caseId)).toBe(CaseStatus.NeedsReview)
      expect(await transactionsOf(h, LedgerReason.FixResendCorrected)).toStrictEqual([])
      expect(await h.db.selectFrom('payments').select('id').execute()).toHaveLength(1)
      expect(await h.db.selectFrom('approvals').select('reviewer').execute()).toStrictEqual([{ reviewer: 'Ana' }])

      h.resendPayments.failWith = undefined
      const retry = await h.gateway.approve({ caseId, proposalId, approver: BEN })

      expect(retry).toMatchObject({ type: 'proposalExecuted' })
      expect(await transactionsOf(h, LedgerReason.FixResendCorrected)).toHaveLength(1)
    })
  })

  describe('when the proposal does not exist', () => {
    it('throws not found', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)

      await expect(h.gateway.approve({ caseId, proposalId: 'missing' as never, approver: ANA })).rejects.toMatchObject({
        status: 404,
      })
    })
  })

  describe('when the proposal belongs to another case', () => {
    it('throws not found for approve and reject, and changes nothing', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.ClosedAccount })
      const other = await openClaimedCase(h)
      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })
      const before = await snapshotOf(h, caseId)

      await expect(h.gateway.approve({ caseId: other.caseId, proposalId, approver: ANA })).rejects.toBeInstanceOf(
        NotFoundError,
      )
      await expect(
        h.gateway.reject({ caseId: other.caseId, proposalId, reviewer: ANA, note: 'No' }),
      ).rejects.toBeInstanceOf(NotFoundError)

      expect(await snapshotOf(h, caseId)).toStrictEqual(before)
    })
  })
})

describe('when another reviewer edits the proposal a reviewer is deciding on', () => {
  async function supersededCase(h: Harness): Promise<{ caseId: CaseId; shown: ProposalId; edited: ProposalId }> {
    const { caseId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.ClosedAccount })
    const shown = await submitStored(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })
    const edited = await submitStored(h, {
      caseId,
      proposal: proposal({ action: 'request_info', params: { message: 'Which account?' } }),
      author: humanAuthor(BEN),
    })

    return { caseId, shown, edited }
  }

  async function approvalRows(h: Harness): Promise<unknown[]> {
    return h.db.selectFrom('approvals').select(['proposal_id', 'reviewer', 'decision', 'note']).execute()
  }

  it.each([
    [
      'approve',
      (h: Harness, caseId: CaseId, shown: ProposalId) =>
        h.gateway.approve({ caseId, proposalId: shown, approver: ANA, note: 'Ok' }),
    ],
    [
      'reject',
      (h: Harness, caseId: CaseId, shown: ProposalId) =>
        h.gateway.reject({ caseId, proposalId: shown, reviewer: ANA, note: 'No' }),
    ],
  ] as const)('refuses to %s the superseded proposal with a 409, and nothing posts', async (_decision, decide) => {
    const h = await createHarness()
    const { caseId, shown, edited } = await supersededCase(h)
    const before = await ledgerTransactionCount(h)
    const auditBefore = await h.audit.listForCase(caseId)

    const error: unknown = await decide(h, caseId, shown).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(ProposalChangedError)
    expect(error).toMatchObject({ status: 409, proposalStatus: ProposalStatus.Superseded })
    expect({
      transactions: await ledgerTransactionCount(h),
      approvals: await approvalRows(h),
      caseStatus: await caseStatus(h, caseId),
      audit: await h.audit.listForCase(caseId),
      edited: (await h.db.selectFrom('proposals').select('status').where('id', '=', edited).executeTakeFirst())?.status,
    }).toStrictEqual({
      transactions: before,
      approvals: [],
      caseStatus: CaseStatus.NeedsReview,
      audit: auditBefore,
      edited: ProposalStatus.Open,
    })
  })

  it('approves the edited proposal the reviewer then sees, and stores and audits the note', async () => {
    const h = await createHarness()
    const { caseId, edited } = await supersededCase(h)

    const result = await h.gateway.approve({
      caseId,
      proposalId: edited,
      approver: ANA,
      note: '  Customer asked to check  ',
    })

    expect(result).toMatchObject({ type: 'proposalExecuted', action: 'request_info' })
    expect(await approvalRows(h)).toStrictEqual([
      { proposal_id: edited, reviewer: 'Ana', decision: 'approve', note: 'Customer asked to check' },
    ])
    expect((await h.audit.listForCase(caseId)).at(-1)).toMatchObject({
      actor: 'Ana',
      event: 'proposal_executed',
      reason: 'Last required approval recorded, fix carried out. Note: Customer asked to check',
    })
  })

  it('records the note of a first of two approvals in the audit trail', async () => {
    const h = await createHarness()
    const { caseId } = await openClaimedCase(h, {
      reasonCode: SepaReasonCode.ClosedAccount,
      amountMajor: DUAL_APPROVAL_MAJOR,
    })
    const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })

    await h.gateway.approve({ caseId, proposalId, approver: ANA, note: 'Amount matches the invoice' })

    expect((await h.audit.listForCase(caseId)).at(-1)).toMatchObject({
      event: 'approval_recorded',
      reason: '1 of 2 approvals. Note: Amount matches the invoice',
    })
  })
})

describe('GatewayService.reject', () => {
  describe('when a reviewer rejects with a note', () => {
    it('escalates the case, then a new human proposal can be approved and the old one cannot', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.ClosedAccount })
      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })

      const rejected = await h.gateway.reject({
        caseId,
        proposalId,
        reviewer: ANA,
        note: 'Customer called, wrong account',
      })

      expect(rejected).toStrictEqual({ type: 'proposalRejected' })
      expect(await caseStatus(h, caseId)).toBe(CaseStatus.Escalated)
      await expect(h.gateway.approve({ caseId, proposalId, approver: BEN })).rejects.toBeInstanceOf(ConflictError)

      const rows = await h.db.selectFrom('approvals').select(['reviewer', 'decision', 'note']).execute()

      expect(rows).toStrictEqual([{ reviewer: 'Ana', decision: 'reject', note: 'Customer called, wrong account' }])

      expect((await h.audit.listForCase(caseId)).at(-1)).toMatchObject({
        actor: 'Ana',
        event: 'proposal_rejected',
        reason: 'Customer called, wrong account',
      })

      const next = await submitStored(h, { caseId, proposal: RETURN, author: humanAuthor(CY) })

      expect(await h.gateway.approve({ caseId, proposalId: next, approver: BEN })).toMatchObject({
        type: 'proposalExecuted',
      })
    })

    it('lets the author reject their own proposal', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)

      await escalateCase(h, caseId)
      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: humanAuthor(ANA) })

      const result = await h.gateway.reject({ caseId, proposalId, reviewer: ANA, note: 'Changed my mind' })

      expect(result).toStrictEqual({ type: 'proposalRejected' })
    })
  })

  describe('when the same reviewer rejects again', () => {
    it('answers as a replay and writes nothing', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.ClosedAccount })
      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })

      await h.gateway.reject({ caseId, proposalId, reviewer: ANA, note: 'Wrong account' })
      const before = await snapshotOf(h, caseId)

      const replay = await h.gateway.reject({ caseId, proposalId, reviewer: ANA, note: 'Wrong account' })

      expect({ replay, after: await snapshotOf(h, caseId) }).toStrictEqual({
        replay: { type: 'decisionReplayed' },
        after: before,
      })
    })
  })

  describe('when the note is empty or the role does not fit', () => {
    it('throws a validation error for an empty note', async () => {
      const h = await createHarness()
      const { caseId } = await openClaimedCase(h)
      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: AGENT_AUTHOR })

      await expect(h.gateway.reject({ caseId, proposalId, reviewer: ANA, note: '  ' })).rejects.toBeInstanceOf(
        ValidationError,
      )
    })

    it('refuses an ops reviewer on a compliance case', async () => {
      const h = await createHarness()
      const creditorName = SAMPLE_SANCTIONS_LIST[0]?.name ?? ''
      const { caseId } = await openClaimedCase(h, { creditorName })
      const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: humanAuthor(COMPLIANCE) })

      const result = await h.gateway.reject({ caseId, proposalId, reviewer: ANA, note: 'No' })

      expect(result).toMatchObject({ type: 'approvalRefused', code: 'role_not_permitted' })
      expect(await caseStatus(h, caseId)).toBe(CaseStatus.NeedsReview)
    })
  })
})

describe('the ledger after the fixes', () => {
  describe('when every case is closed', () => {
    it('has zero in both suspense accounts and every transaction balanced', async () => {
      const h = await createHarness()

      const closeReturn = async (options: Parameters<typeof openClaimedCase>[1]): Promise<void> => {
        const { caseId } = await openClaimedCase(h, { reasonCode: SepaReasonCode.ClosedAccount, ...options })
        const proposalId = await submitStored(h, { caseId, proposal: RETURN, author: RULES_AUTHOR })

        await h.gateway.approve({ caseId, proposalId, approver: ANA })
        if (options?.amountMajor === DUAL_APPROVAL_MAJOR) await h.gateway.approve({ caseId, proposalId, approver: BEN })
      }

      await closeReturn({})
      await closeReturn({ amountMajor: DUAL_APPROVAL_MAJOR })
      const resendCase = await openClaimedCase(h)
      const resend = proposal({ action: 'resend_corrected', params: { creditorName: '[NAME:creditor]' } })
      const resendId = await submitStored(h, { caseId: resendCase.caseId, proposal: resend, author: AGENT_AUTHOR })

      await h.gateway.approve({ caseId: resendCase.caseId, proposalId: resendId, approver: ANA })
      await h.gateway.approve({ caseId: resendCase.caseId, proposalId: resendId, approver: BEN })
      const stable = await openClaimedCase(h, { stablecoin: true, amountMajor: 25n })

      await escalateCase(h, stable.caseId)
      const stableId = await submitStored(h, { caseId: stable.caseId, proposal: RETURN, author: humanAuthor(CY) })

      await h.gateway.approve({ caseId: stable.caseId, proposalId: stableId, approver: ANA })

      expect(await balanceOf(h, 'suspense_sepa')).toBe(0n)
      expect(await balanceOf(h, 'suspense_stable')).toBe(0n)
      expect(await balanceOf(h, 'acme_gmbh_usdc')).toBe(0n)

      const closed = await h.db.selectFrom('cases').select('status').execute()

      expect(new Set(closed.map((row) => row.status))).toStrictEqual(new Set([CaseStatus.Closed]))

      const transactions = await h.ledger.listTransactions({ limit: 1_000 })

      for (const transaction of transactions) {
        expect(transaction.entries.reduce((total, entry) => total + entry.amount, 0n)).toBe(0n)
      }
    })
  })
})
