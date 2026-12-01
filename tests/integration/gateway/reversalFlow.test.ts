import { randomUUID } from 'node:crypto'

import { afterAll, describe, expect, it } from 'vitest'

import { ConflictError, NotFoundError, ValidationError } from '../../../src/errors'
import { LedgerKey } from '../../../src/ledger/ledger'
import { SepaReasonCode } from '../../../contract/rails/reasonCodes'
import { CaseRoute, CaseStatus } from '../../../contract/cases/caseEnums'
import { LedgerReason, ReversalRequestStatus } from '../../../contract/ledger/ledgerEnums'
import { PaymentStatus } from '../../../contract/payments/payment'
import { Role } from '../../../contract/auth/session'
import {
  ANA,
  BEN,
  CY,
  RULES_AUTHOR,
  balanceOf,
  databases,
  openClaimedCase,
  proposal,
  reviewer,
  submitStored,
  transactionsOf,
} from './gatewayHarness'
import {
  CUSTOMER,
  FUNDED,
  FUNDING,
  auditOf,
  createReversalHarness,
  fundCustomer,
  insertOpenRequest,
  openRequest,
  requestReversal,
  reversalsOf,
  transfer,
} from './reversalHarness'

import type { ReversalHarness } from './reversalHarness'
import type { TransactionId } from '../../../contract/ids/entityIds'

afterAll(() => databases.dropAll())

const APPROVERS = 6

async function requestStatus(harness: ReversalHarness, transactionId: TransactionId) {
  return harness.db
    .selectFrom('reversal_requests')
    .select(['status', 'reversal_id'])
    .where('transaction_id', '=', transactionId)
    .execute()
}

/** A rules return approved by Ana: the payment ends `resolved` and its case `closed`, with the fix posted. */
async function resolvedCase(harness: ReversalHarness) {
  const opened = await openClaimedCase(harness, { reasonCode: SepaReasonCode.ClosedAccount })
  const proposalId = await submitStored(harness, {
    caseId: opened.caseId,
    proposal: proposal({ action: 'return_to_sender' }),
    author: RULES_AUTHOR,
  })

  const outcome = await harness.gateway.approve({ caseId: opened.caseId, proposalId, approver: ANA })

  if (outcome.type !== 'proposalExecuted' || outcome.transactionId === undefined) throw new Error('fix not posted')

  return { ...opened, fixId: outcome.transactionId }
}

describe('ReversalDesk', () => {
  describe('when a request gets two approvals from other people', () => {
    it('posts the reversal under reversal:<id>, restores the balances and audits every step', async () => {
      const h = await createReversalHarness()
      const fundingId = await fundCustomer(h)
      const requestId = await openRequest(h, fundingId, ANA)

      const first = await h.desk.approve({ requestId, reviewer: BEN, note: 'Checked the statement' })
      const second = await h.desk.approve({ requestId, reviewer: CY })

      const [reversal] = await reversalsOf(h, fundingId)

      expect(first).toStrictEqual({ type: 'reversalApprovalRecorded', requestId, approvals: 1, approvalsRequired: 2 })
      expect(second).toStrictEqual({ type: 'reversalPosted', requestId, reversalId: reversal?.id })
      expect(reversal).toStrictEqual({
        id: reversal?.id,
        idempotency_key: LedgerKey.reversal(fundingId),
        reason: LedgerReason.Reversal,
      })
      expect({ customer: await balanceOf(h, CUSTOMER), funding: await balanceOf(h, FUNDING) }).toStrictEqual({
        customer: 0n,
        funding: 0n,
      })
      expect(await requestStatus(h, fundingId)).toStrictEqual([
        { status: ReversalRequestStatus.Posted, reversal_id: reversal?.id },
      ])

      const stored = await h.requests.findDetail(requestId)

      expect(stored?.decisions.map(({ reviewer: name, decision, note }) => ({ name, decision, note }))).toStrictEqual([
        { name: 'Ben', decision: 'approve', note: 'Checked the statement' },
        { name: 'Cy', decision: 'approve', note: null },
      ])
      expect(await auditOf(h, fundingId, reversal?.id ?? '')).toStrictEqual([
        {
          case_id: null,
          actor: 'Ana',
          event: 'reversal_requested',
          decision: 'allowed',
          reason: 'Posted to the wrong account',
          reference: fundingId,
        },
        {
          case_id: null,
          actor: 'Ben',
          event: 'reversal_approval_recorded',
          decision: 'allowed',
          reason: '1 of 2 approvals. Note: Checked the statement',
          reference: fundingId,
        },
        {
          case_id: null,
          actor: 'Cy',
          event: 'reversal_posted',
          decision: 'allowed',
          reason: `Last required approval recorded, reversal ${reversal?.id} posted`,
          reference: reversal?.id,
        },
      ])
    })
  })

  describe('when many approvers approve at once', () => {
    it('records two approvals, posts once and refuses the rest as closed', async () => {
      const h = await createReversalHarness()
      const fundingId = await fundCustomer(h)
      const requestId = await openRequest(h, fundingId, ANA)
      const approvers = Array.from({ length: APPROVERS }, (_, i) => reviewer(`Approver ${i}`))

      const results = await Promise.allSettled(
        approvers.map((approver) => h.desk.approve({ requestId, reviewer: approver })),
      )
      const types = results.map((r) => (r.status === 'fulfilled' ? r.value.type : r.reason instanceof ConflictError))

      expect(types.filter((type) => type === 'reversalApprovalRecorded')).toHaveLength(1)
      expect(types.filter((type) => type === 'reversalPosted')).toHaveLength(1)
      expect(types.filter((type) => type === true)).toHaveLength(APPROVERS - 2)
      expect(await reversalsOf(h, fundingId)).toHaveLength(1)
      expect(await h.db.selectFrom('reversal_approvals').select('id').execute()).toHaveLength(2)
      expect(await balanceOf(h, CUSTOMER)).toBe(0n)
    })
  })

  describe('when two people request the same reversal at once', () => {
    it('opens one request and refuses the other', async () => {
      const h = await createReversalHarness()
      const fundingId = await fundCustomer(h)

      const outcomes = await Promise.all([requestReversal(h, fundingId, ANA), requestReversal(h, fundingId, BEN)])

      expect(outcomes.map((outcome) => outcome.type).sort()).toStrictEqual(['reversalRefused', 'reversalRequested'])
      expect(await requestStatus(h, fundingId)).toStrictEqual([{ status: 'open', reversal_id: null }])
    })
  })

  describe('refusals of a request', () => {
    it('refuses a reversal of a reversal and a second reversal, and audits both', async () => {
      const h = await createReversalHarness()
      const fundingId = await fundCustomer(h)
      const requestId = await openRequest(h, fundingId, ANA)

      await h.desk.approve({ requestId, reviewer: BEN })
      await h.desk.approve({ requestId, reviewer: CY })

      const [reversal] = await reversalsOf(h, fundingId)
      const reversalId = reversal?.id as TransactionId

      const ofReversal = await requestReversal(h, reversalId, ANA)
      const again = await requestReversal(h, fundingId, ANA)

      expect([ofReversal, again]).toStrictEqual([
        { type: 'reversalRefused', code: 'reversal_of_reversal', reason: 'A reversal cannot be reversed' },
        {
          type: 'reversalRefused',
          code: 'already_reversed',
          reason: `The transaction is already reversed by ${reversalId}`,
        },
      ])

      const blocked = (await auditOf(h, fundingId, reversalId)).filter((entry) => entry.decision === 'blocked')

      expect(blocked.map((entry) => [entry.event, entry.reference])).toStrictEqual([
        ['reversal_request_blocked', reversalId],
        ['reversal_request_blocked', fundingId],
      ])
    })

    it('refuses a second request while one is open', async () => {
      const h = await createReversalHarness()
      const fundingId = await fundCustomer(h)

      await openRequest(h, fundingId, ANA)

      expect(await requestReversal(h, fundingId, BEN)).toStrictEqual({
        type: 'reversalRefused',
        code: 'request_already_open',
        reason: 'A reversal of this transaction is already waiting for approval',
      })
    })

    it('refuses a posting of a payment in flight, and allows one of a resolved payment', async () => {
      const h = await createReversalHarness()
      const inFlight = await openClaimedCase(h, { reasonCode: SepaReasonCode.ReasonNotSpecified })
      const [hold] = (await transactionsOf(h, LedgerReason.PaymentHold)).filter(
        (transaction) => transaction.reference.paymentId === inFlight.paymentId,
      )

      expect(await requestReversal(h, hold?.id as TransactionId, ANA)).toStrictEqual({
        type: 'reversalRefused',
        code: 'payment_not_final',
        reason: 'The payment is failed: a posting of a payment in flight is reversed only once the payment is final',
      })

      await fundCustomer(h)
      const resolved = await resolvedCase(h)

      expect((await requestReversal(h, resolved.fixId, BEN)).type).toBe('reversalRequested')
    })

    it('refuses when the customer no longer holds the money', async () => {
      const h = await createReversalHarness()
      const fundingId = await fundCustomer(h)

      await transfer(h, { from: CUSTOMER, to: FUNDING, amount: 1n })

      expect(await requestReversal(h, fundingId, ANA)).toStrictEqual({
        type: 'reversalRefused',
        code: 'customer_balance_too_low',
        reason: `Customer account ${CUSTOMER} no longer holds the amount the reversal takes back`,
      })
      expect(await requestStatus(h, fundingId)).toStrictEqual([])
    })

    it('answers a replayed idempotency key with the first request and refuses one reused for another', async () => {
      const h = await createReversalHarness()
      const fundingId = await fundCustomer(h)
      const request = {
        transactionId: fundingId,
        requester: ANA,
        reason: 'Wrong account',
        idempotencyKey: randomUUID(),
      }

      const first = await h.desk.request(request)
      const replay = await h.desk.request(request)

      expect(replay).toStrictEqual(first)
      await expect(h.desk.request({ ...request, reason: 'Another reason' })).rejects.toThrow(ConflictError)
      expect(await requestStatus(h, fundingId)).toHaveLength(1)
    })
  })

  describe('refusals of a decision', () => {
    it('refuses the requester as approver, under any spelling of the name, and audits it', async () => {
      const h = await createReversalHarness()
      const fundingId = await fundCustomer(h)
      const requestId = await openRequest(h, fundingId, ANA)

      const refused = await h.desk.approve({ requestId, reviewer: reviewer(' ana ') })

      expect(refused).toStrictEqual({
        type: 'reversalRefused',
        code: 'requester_cannot_approve',
        reason: 'The requester of a reversal cannot approve it',
      })
      expect((await auditOf(h, fundingId)).map((entry) => [entry.actor, entry.event, entry.decision])).toStrictEqual([
        ['Ana', 'reversal_requested', 'allowed'],
        [' ana ', 'reversal_approval_blocked', 'blocked'],
      ])
      expect((await h.requests.findDetail(requestId))?.decisions).toStrictEqual([])
    })

    it('answers the same approver twice with a replay, before and after posting, and records one decision', async () => {
      const h = await createReversalHarness()
      const fundingId = await fundCustomer(h)
      const requestId = await openRequest(h, fundingId, ANA)

      await h.desk.approve({ requestId, reviewer: BEN })
      const replay = await h.desk.approve({ requestId, reviewer: reviewer('ben') })

      await h.desk.approve({ requestId, reviewer: CY })
      const afterPosting = await h.desk.approve({ requestId, reviewer: CY })

      expect([replay, afterPosting]).toStrictEqual([
        { type: 'reversalDecisionReplayed', requestId },
        { type: 'reversalDecisionReplayed', requestId },
      ])
      expect(await h.db.selectFrom('reversal_approvals').select('reviewer').execute()).toHaveLength(2)
      expect(await reversalsOf(h, fundingId)).toHaveLength(1)
      await expect(h.desk.reject({ requestId, reviewer: BEN, note: 'Changed my mind' })).rejects.toThrow(ConflictError)
    })

    it('ends the request on a rejection with a note, and refuses decisions after it', async () => {
      const h = await createReversalHarness()
      const fundingId = await fundCustomer(h)
      const requestId = await openRequest(h, fundingId, ANA)

      await expect(h.desk.reject({ requestId, reviewer: BEN, note: '  ' })).rejects.toThrow(ValidationError)

      const rejected = await h.desk.reject({ requestId, reviewer: BEN, note: 'The funding was right' })

      expect(rejected).toStrictEqual({ type: 'reversalRejected', requestId })
      await expect(h.desk.approve({ requestId, reviewer: CY })).rejects.toThrow('already rejected')
      expect(await requestStatus(h, fundingId)).toStrictEqual([{ status: 'rejected', reversal_id: null }])
      expect(await reversalsOf(h, fundingId)).toStrictEqual([])
      expect((await auditOf(h, fundingId)).at(-1)).toStrictEqual({
        case_id: null,
        actor: 'Ben',
        event: 'reversal_rejected',
        decision: 'allowed',
        reason: 'The funding was right',
        reference: fundingId,
      })
      expect((await openRequest(h, fundingId, CY)).length).toBeGreaterThan(0)
    })

    it('lets the requester withdraw their own request', async () => {
      const h = await createReversalHarness()
      const fundingId = await fundCustomer(h)
      const requestId = await openRequest(h, fundingId, ANA)

      expect(await h.desk.reject({ requestId, reviewer: ANA, note: 'Wrong transaction' })).toStrictEqual({
        type: 'reversalRejected',
        requestId,
      })
    })

    it('closes the request without posting when the last approval comes after the customer spent the money', async () => {
      const h = await createReversalHarness()
      const fundingId = await fundCustomer(h)
      const requestId = await openRequest(h, fundingId, ANA)

      await h.desk.approve({ requestId, reviewer: BEN })
      await transfer(h, { from: CUSTOMER, to: FUNDING, amount: FUNDED / 2n })

      const outcome = await h.desk.approve({ requestId, reviewer: CY })

      expect(outcome).toStrictEqual({
        type: 'reversalInvalidated',
        requestId,
        reason: `Customer account ${CUSTOMER} no longer holds the amount the reversal takes back`,
      })
      expect(await requestStatus(h, fundingId)).toStrictEqual([{ status: 'rejected', reversal_id: null }])
      expect(await reversalsOf(h, fundingId)).toStrictEqual([])
      expect((await auditOf(h, fundingId)).at(-1)?.event).toBe('reversal_invalidated')
    })
  })

  describe('roles', () => {
    it('hides a compliance case posting from ops and lets compliance act on it, auditing on the case', async () => {
      const h = await createReversalHarness()
      const compliance = await openClaimedCase(h, { reasonCode: SepaReasonCode.RegulatoryReason })
      const [hold] = (await transactionsOf(h, LedgerReason.PaymentHold)).filter(
        (transaction) => transaction.reference.paymentId === compliance.paymentId,
      )
      const holdId = hold?.id as TransactionId
      const requestId = await insertOpenRequest(h, holdId, 'Dana')

      expect((await h.cases.findCase(compliance.caseId))?.route).toBe(CaseRoute.Compliance)
      await expect(requestReversal(h, holdId, BEN)).rejects.toThrow(NotFoundError)
      await expect(h.desk.approve({ requestId, reviewer: BEN })).rejects.toThrow(NotFoundError)
      await expect(h.desk.reject({ requestId, reviewer: BEN, note: 'No' })).rejects.toThrow(NotFoundError)
      expect((await h.requests.listOpen({ excludeRoute: CaseRoute.Compliance })).map((r) => r.id)).toStrictEqual([])
      expect((await h.requests.listOpen({})).map((r) => r.id)).toStrictEqual([requestId])

      const byCompliance = await requestReversal(h, holdId, reviewer('Eve', Role.Compliance))

      expect(byCompliance).toMatchObject({ type: 'reversalRefused', code: 'request_already_open' })
      expect((await auditOf(h, holdId)).map((entry) => [entry.case_id, entry.event])).toStrictEqual([
        [compliance.caseId, 'reversal_request_blocked'],
      ])
    })
  })

  describe('a reversal of a resolved payment fix', () => {
    it('moves the money back to suspense and leaves the payment and case as they were', async () => {
      const h = await createReversalHarness()

      await fundCustomer(h)
      const resolved = await resolvedCase(h)
      const requestId = await openRequest(h, resolved.fixId, BEN)

      await h.desk.approve({ requestId, reviewer: CY })
      const posted = await h.desk.approve({ requestId, reviewer: reviewer('Dee') })

      const payment = await h.db
        .selectFrom('payments')
        .select('status')
        .where('id', '=', resolved.paymentId)
        .executeTakeFirst()

      expect(posted.type).toBe('reversalPosted')
      expect({
        suspense: await balanceOf(h, 'suspense_sepa'),
        payment: payment?.status,
        caseStatus: (await h.cases.findCase(resolved.caseId))?.status,
        auditCase: (await auditOf(h, resolved.fixId))
          .filter((entry) => entry.event.startsWith('reversal_'))
          .map((entry) => entry.case_id),
      }).toStrictEqual({
        suspense: resolved.amount,
        payment: PaymentStatus.Resolved,
        caseStatus: CaseStatus.Closed,
        auditCase: [resolved.caseId, resolved.caseId],
      })
    })
  })
})
