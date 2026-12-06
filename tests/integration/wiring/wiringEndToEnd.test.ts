import { afterAll, afterEach, describe, expect, it } from 'vitest'

import { createCaseRouter } from '../../../src/caseProcessor/wiring'
import { AGENT_NOT_CONFIGURED_REASON } from '../../../src/caseProcessor/caseRouting.service'
import { MAX_CUSTOMER_REPLY_LENGTH } from '../../../contract/api/caseActionApi.types'
import { toMinorUnits } from '../../../contract/money/minorUnits'
import { createLogger } from '../../../src/logger/logger'
import { proposalResponse } from '../../../src/agent/__tests__/agentTestSupport'
import {
  BAD_IBAN_ACCOUNT,
  balanceOf,
  caseOf,
  CLOSED_ACCOUNT,
  COMPLIANCE_DANA,
  COMPLIANCE_EVE,
  cookieOf,
  CORRECTED_IBAN,
  createHarness,
  createPayment,
  databases,
  deliverRailEvents,
  FUNDED,
  OPS_ANA,
  OPS_BEN,
  paymentStatusOf,
  processAll,
  REGULATORY_ACCOUNT,
  SANCTIONED_NAME,
  sepaPaymentBody,
} from './wiringHarness'

import { accountIdSchema, caseIdSchema } from '../../../contract/ids/entityIds.types'

import type { LlmResponse } from '../../../src/agent/llm/llmClient.types'
import type { Harness } from './wiringHarness'
import type { Session } from '../../../contract/auth/session.types'

const SMALL_AMOUNT = 10_000n
/** More than the 200 transactions the explorer lists. */
const LEDGER_FILLER = 205
/** At or above DUAL_APPROVAL_AMOUNT (10,000 EUR): two approvals. */
const LARGE_AMOUNT = 1_200_000n
const KEY = { idempotencyKey: 'k' }

interface CaseListResponseBody {
  readonly cases: readonly { readonly status: string; readonly route: string }[]
  readonly hiddenComplianceCount: number
}

const harnesses: Harness[] = []
afterEach(async () => {
  for (const harness of harnesses.splice(0)) await harness.stop()
})
afterAll(() => databases.dropAll())

async function start(...responses: LlmResponse[]): Promise<Harness> {
  const harness = await createHarness(responses)

  harnesses.push(harness)

  return harness
}

/** Decisions name the proposal the reviewer sees: the case's latest, or a placeholder when it has none. */
const DECISIONS: readonly string[] = ['approve', 'reject']
const NO_PROPOSAL = 'no-proposal'

async function latestProposalId(harness: Harness, caseId: string): Promise<string> {
  const row = await harness.db
    .selectFrom('proposals')
    .select('id')
    .where('case_id', '=', caseId)
    .orderBy('created_at', 'desc')
    .limit(1)
    .executeTakeFirst()

  return row?.id ?? NO_PROPOSAL
}

/** An edit names the open proposal the reviewer sees, or `null` when the case has none. */
async function openProposalId(harness: Harness, caseId: string): Promise<string | null> {
  const row = await harness.db
    .selectFrom('proposals')
    .select('id')
    .where('case_id', '=', caseId)
    .where('status', '=', 'open')
    .executeTakeFirst()

  return row?.id ?? null
}

async function sentBody(harness: Harness, caseId: string, action: string, body: object): Promise<object> {
  if (DECISIONS.includes(action)) return { proposalId: await latestProposalId(harness, caseId), ...body }
  if (action === 'proposals') return { replacesProposalId: await openProposalId(harness, caseId), ...body }

  return body
}

async function act(harness: Harness, session: Session, caseId: string, action: string, body: object = KEY) {
  const sent = await sentBody(harness, caseId, action, body)

  return harness.api.post(`/api/cases/${caseId}/${action}`).set('cookie', cookieOf(session)).send(sent)
}

async function openCaseOf(harness: Harness, creditorAccount: string, amount: bigint, creditorName?: string) {
  const paymentId = await createPayment(harness, { creditorAccount, amount, ...(creditorName ? { creditorName } : {}) })

  await deliverRailEvents(harness)

  return { paymentId, ...(await caseOf(harness, paymentId)) }
}

async function suspenseBalances(harness: Harness): Promise<bigint[]> {
  return [await balanceOf(harness, 'suspense_sepa'), await balanceOf(harness, 'holds_sepa')]
}

const CUSTOMER_NAME = 'acme_gmbh_eur'

async function countProposals(harness: Harness): Promise<number> {
  const row = await harness.db
    .selectFrom('proposals')
    .select((eb) => eb.fn.countAll<string>().as('total'))
    .executeTakeFirstOrThrow()

  return Number(row.total)
}

async function paymentOf(harness: Harness, caseId: string): Promise<string> {
  const row = await harness.db
    .selectFrom('cases')
    .select('payment_id')
    .where('id', '=', caseId)
    .executeTakeFirstOrThrow()

  return row.payment_id
}

describe('the system wired end to end', () => {
  describe('a closed beneficiary account (AC04, a rule)', () => {
    it('opens a case, gets a rules proposal, and an approval returns the money with suspense at zero', async () => {
      const h = await start()
      const { paymentId, id: caseId, route, status } = await openCaseOf(h, CLOSED_ACCOUNT, SMALL_AMOUNT)

      expect({ route, status, payment: await paymentStatusOf(h, paymentId) }).toStrictEqual({
        route: 'rules',
        status: 'new',
        payment: 'failed',
      })

      expect(await suspenseBalances(h)).toStrictEqual([SMALL_AMOUNT, 0n])

      await processAll(h.processorFor('worker-1'))
      const proposed = await h.api.get(`/api/cases/${caseId}`).set('cookie', cookieOf(OPS_ANA))
      const approved = await act(h, OPS_ANA, caseId, 'approve')

      expect(proposed.body).toMatchObject({
        summary: { status: 'needs_review', reasonCode: 'AC04', amount: '10000' },
        proposal: { source: 'rules', status: 'open', approvalsRequired: 1 },
        ledgerPreview: {
          entries: [
            { accountName: 'suspense_sepa', amount: '-10000', currency: 'EUR' },
            { accountName: CUSTOMER_NAME, amount: '10000', currency: 'EUR' },
          ],
          policy: { type: 'policyAllowed', approvalsRequired: 1 },
        },
      })

      expect(approved.body).toMatchObject({ summary: { status: 'closed' }, proposal: { status: 'approved' } })

      expect({
        customer: await balanceOf(h, 'acme_gmbh_eur'),
        suspense: await suspenseBalances(h),
        payment: await paymentStatusOf(h, paymentId),
        llmCalls: h.llm.requests.length,
      }).toStrictEqual({ customer: FUNDED, suspense: [0n, 0n], payment: 'resolved', llmCalls: 0 })
    })

    it('needs a second reviewer above the dual approval amount, and answers a repeated approval as a replay', async () => {
      const h = await start()
      const { id: caseId } = await openCaseOf(h, CLOSED_ACCOUNT, LARGE_AMOUNT)

      await processAll(h.processorFor('worker-1'))

      const first = await act(h, OPS_ANA, caseId, 'approve')
      const auditAfterFirst = await h.db.selectFrom('audit_log').select('id').execute()
      const repeated = await act(h, OPS_ANA, caseId, 'approve')
      const auditAfterRepeat = await h.db.selectFrom('audit_log').select('id').execute()
      const second = await act(h, OPS_BEN, caseId, 'approve')

      expect({
        first: [first.status, first.body.proposal.approvals.length, first.body.summary.status],
        repeated: [repeated.status, repeated.body.proposal.approvals, repeated.body.summary.status],
        auditUnchanged: auditAfterRepeat.length === auditAfterFirst.length,
        second: [second.status, second.body.summary.status],
        customer: await balanceOf(h, 'acme_gmbh_eur'),
        suspense: await suspenseBalances(h),
      }).toStrictEqual({
        first: [200, 1, 'needs_review'],
        repeated: [200, first.body.proposal.approvals, 'needs_review'],
        auditUnchanged: true,
        second: [200, 'closed'],
        customer: FUNDED,
        suspense: [0n, 0n],
      })
    })

    it('escalates on reject and lets a reviewer propose the next action', async () => {
      const h = await start()
      const { id: caseId } = await openCaseOf(h, CLOSED_ACCOUNT, SMALL_AMOUNT)

      await processAll(h.processorFor('worker-1'))

      const noNote = await act(h, OPS_ANA, caseId, 'reject', { ...KEY, note: ' ' })
      const rejected = await act(h, OPS_ANA, caseId, 'reject', { ...KEY, note: 'Customer asked to wait' })

      expect([
        noNote.status,
        rejected.status,
        rejected.body.summary.status,
        rejected.body.proposal.status,
      ]).toStrictEqual([400, 200, 'escalated', 'rejected'])
    })
  })

  describe('the case queue and overview', () => {
    it('filters by status, rail and route, and counts every status', async () => {
      const h = await start()

      await openCaseOf(h, CLOSED_ACCOUNT, SMALL_AMOUNT)
      await openCaseOf(h, REGULATORY_ACCOUNT, SMALL_AMOUNT)
      await processAll(h.processorFor('worker-1'))

      const get = async (query: string, session: Session): Promise<CaseListResponseBody> => {
        const res = await h.api.get(`/api/cases${query}`).set('cookie', cookieOf(session))

        return res.body as CaseListResponseBody
      }

      const review = await get('?status=needs_review&rail=sepa', COMPLIANCE_DANA)
      const stablecoin = await get('?rail=stablecoin', COMPLIANCE_DANA)
      const compliance = await get('?route=compliance', COMPLIANCE_DANA)
      const complianceAsOps = await get('?route=compliance', OPS_ANA)
      const overview = await h.api.get('/api/overview').set('cookie', cookieOf(COMPLIANCE_DANA))

      expect({
        review: review.cases.map((row) => row.status),
        stablecoin: stablecoin.cases.length,
        compliance: compliance.cases.map((row) => row.route),
        complianceAsOps,
        counts: overview.body.caseCounts,
        suspense: overview.body.suspense,
      }).toStrictEqual({
        review: ['needs_review'],
        stablecoin: 0,
        compliance: ['compliance'],
        complianceAsOps: {
          cases: [],
          total: 0,
          page: 1,
          pageSize: 50,
          statusCounts: { new: 0, processing: 0, needs_review: 0, awaiting_info: 0, escalated: 0, closed: 0 },
          hiddenComplianceCount: 1,
        },
        counts: { new: 0, processing: 0, needs_review: 1, awaiting_info: 0, escalated: 1, closed: 0 },
        suspense: [
          { rail: 'sepa', currency: 'EUR', balance: String(SMALL_AMOUNT * 2n) },
          { rail: 'stablecoin', currency: 'USDC', balance: '0' },
        ],
      })
    })
  })

  describe('a wrong IBAN with the corrected one in a customer message (AC01, the agent)', () => {
    it('asks the customer, runs again with the reply, and funds the resent payment from suspense', async () => {
      const h = await start(
        proposalResponse({
          action: 'request_info',
          params: { message: 'Please send the correct IBAN' },
          confidence: 'medium',
          reasoning: 'The IBAN was rejected as incorrect and no corrected one is known',
          evidenceRefs: [],
        }),
        proposalResponse({
          action: 'resend_corrected',
          params: { creditorAccount: '[IBAN:message#1]' },
          confidence: 'high',
          reasoning: 'The customer sent a corrected IBAN',
          evidenceRefs: [],
        }),
      )

      const { paymentId, id: caseId } = await openCaseOf(h, BAD_IBAN_ACCOUNT, SMALL_AMOUNT)
      const processor = h.processorFor('worker-1')

      await processAll(processor)
      const asked = await act(h, OPS_ANA, caseId, 'approve')
      const early = await act(h, OPS_ANA, caseId, 'reply', { ...KEY, text: ' ' })
      const replied = await act(h, OPS_ANA, caseId, 'reply', { ...KEY, text: `Please use ${CORRECTED_IBAN}` })
      const duplicate = await act(h, OPS_ANA, caseId, 'reply', { ...KEY, text: 'again' })

      await processAll(processor)
      const proposed = await h.api.get(`/api/cases/${caseId}`).set('cookie', cookieOf(OPS_ANA))
      const first = await act(h, OPS_ANA, caseId, 'approve')
      const second = await act(h, OPS_BEN, caseId, 'approve')

      await deliverRailEvents(h)

      expect([asked.body.summary.status, early.status, replied.body.summary.status, duplicate.status]).toStrictEqual([
        'awaiting_info',
        400,
        'new',
        409,
      ])

      expect(proposed.body.proposal).toMatchObject({
        source: 'agent',
        model: 'mock-model',
        proposal: { action: 'resend_corrected', params: { creditorAccount: CORRECTED_IBAN } },
        approvalsRequired: 2,
      })

      expect([first.body.summary.status, second.body.summary.status]).toStrictEqual(['needs_review', 'closed'])

      const resent = await h.db
        .selectFrom('payments')
        .select(['id', 'status', 'creditor_name', 'creditor_account', 'resends_payment_id'])
        .where('resends_payment_id', '=', paymentId)
        .executeTakeFirstOrThrow()

      expect({
        original: await paymentStatusOf(h, paymentId),
        resent: [resent.status, resent.creditor_name, resent.creditor_account],
        suspense: await suspenseBalances(h),
        railSettlement: await balanceOf(h, 'rail_settlement_sepa'),
        customer: await balanceOf(h, 'acme_gmbh_eur'),
      }).toStrictEqual({
        original: 'resolved',
        resent: ['settled', 'Hans Becker', CORRECTED_IBAN],
        suspense: [0n, 0n],
        railSettlement: SMALL_AMOUNT,
        customer: FUNDED - SMALL_AMOUNT,
      })

      const transactions = await h.api.get(`/api/ledger/transactions?caseId=${caseId}`).set('cookie', cookieOf(OPS_ANA))

      expect(transactions.body.transactions.map((tx: { reason: string }) => tx.reason)).toStrictEqual([
        'fix_resend_corrected',
      ])
    })

    it('blocks an agent resend on a network the rail does not know, and escalates the case', async () => {
      const h = await start()
      const { id: caseId } = await openCaseOf(h, BAD_IBAN_ACCOUNT, SMALL_AMOUNT)
      const claimed = await h.queueFor('worker-1').claimNext()

      const submitted = await h.gateway.submit({
        caseId: caseIdSchema.parse(caseId),
        proposal: {
          action: 'resend_corrected',
          params: { network: 'solana' },
          confidence: 'high',
          reasoning: 'Wrong network',
          evidenceRefs: [],
        },
        author: { type: 'agentAuthor', model: 'mock-model', promptVersion: 'v1' },
        lockedBy: claimed?.lockedBy ?? '',
      })

      const audit = await h.api.get('/api/audit?decision=blocked').set('cookie', cookieOf(OPS_ANA))

      expect(submitted).toStrictEqual({
        type: 'proposalBlocked',
        reason: 'Agent parameter network is not a known network',
      })

      expect(audit.body.rows).toMatchObject([{ caseId, decision: 'blocked', action: 'resend_corrected' }])

      expect((await h.api.get(`/api/cases/${caseId}`).set('cookie', cookieOf(OPS_ANA))).body.summary.status).toBe(
        'escalated',
      )
    })

    it('escalates with "agent not configured" when no model is configured', async () => {
      const h = await start()
      const { id: caseId } = await openCaseOf(h, BAD_IBAN_ACCOUNT, SMALL_AMOUNT)
      const queue = h.queueFor('worker-1')

      const router = createCaseRouter({
        db: h.db,
        queue,
        logger: createLogger('silent'),
        llm: { ANTHROPIC_API_KEY: undefined, LLM_AGENT_MODEL: 'model' },
      })

      const claimed = await queue.claimNext()

      const outcome = claimed === undefined ? undefined : await router.routeCase(claimed)

      const detail = await h.api.get(`/api/cases/${caseId}`).set('cookie', cookieOf(OPS_ANA))

      expect({ outcome, status: detail.body.summary.status, llmCalls: h.llm.requests.length }).toStrictEqual({
        outcome: { type: 'caseEscalated', reason: AGENT_NOT_CONFIGURED_REASON },
        status: 'escalated',
        llmCalls: 0,
      })
    })
  })

  describe('a sanctions near-match at creation', () => {
    it('is rejected before the hold: no posting, no rail event, no case, and a replay gets the same answer', async () => {
      const h = await start()
      const body = sepaPaymentBody({
        creditorAccount: CLOSED_ACCOUNT,
        amount: SMALL_AMOUNT,
        creditorName: SANCTIONED_NAME,
      })
      const post = () => h.api.post('/api/payments').set('cookie', cookieOf(OPS_ANA)).send(body)

      const created = await post()
      const replay = await post()

      await deliverRailEvents(h)
      await processAll(h.processorFor('worker-1'))
      const paymentId = String(created.body.id)

      const inbox = await h.db.selectFrom('rail_event_inbox').select('id').where('payment_id', '=', paymentId).execute()
      const events = await h.db
        .selectFrom('payment_events')
        .select(['id', 'type'])
        .where('payment_id', '=', paymentId)
        .execute()
      const cases = await h.db.selectFrom('cases').select('id').execute()
      const postings = await h.db
        .selectFrom('ledger_transactions')
        .select('id')
        .where('payment_id', '=', paymentId)
        .execute()

      expect({ status: created.status, payment: created.body.status, replay: replay.body }).toStrictEqual({
        status: 201,
        payment: 'rejected',
        replay: created.body,
      })

      expect({ inbox, events, cases, postings, customer: await balanceOf(h, 'acme_gmbh_eur') }).toStrictEqual({
        inbox: [],
        events: [{ id: `${paymentId}:screened`, type: 'rejected' }],
        cases: [],
        postings: [],
        customer: FUNDED,
      })
    })
  })

  describe('a compliance case (RR04)', () => {
    it('goes to compliance: no rules or agent proposal, hidden from ops, handled by compliance reviewers', async () => {
      const h = await start()
      const { id: caseId, route, status } = await openCaseOf(h, REGULATORY_ACCOUNT, SMALL_AMOUNT)

      const processed = await processAll(h.processorFor('worker-1'))
      const asOps = await h.api.get(`/api/cases/${caseId}`).set('cookie', cookieOf(OPS_ANA))
      const approveAsOps = await act(h, OPS_ANA, caseId, 'approve')
      const queueAsOps = await h.api.get('/api/cases').set('cookie', cookieOf(OPS_ANA))
      const overviewAsOps = await h.api.get('/api/overview').set('cookie', cookieOf(OPS_ANA))
      const auditAsOps = await h.api.get('/api/audit').set('cookie', cookieOf(OPS_ANA))
      const auditAsCompliance = await h.api.get('/api/audit').set('cookie', cookieOf(COMPLIANCE_DANA))

      expect({
        route,
        status,
        processed,
        proposals: await countProposals(h),
        llmCalls: h.llm.requests.length,
      }).toStrictEqual({
        route: 'compliance',
        status: 'escalated',
        processed: 0,
        proposals: 0,
        llmCalls: 0,
      })

      expect([asOps.status, approveAsOps.status]).toStrictEqual([404, 404])
      expect(queueAsOps.body).toMatchObject({ cases: [], total: 0, hiddenComplianceCount: 1 })
      expect(overviewAsOps.body.caseCounts.escalated).toBe(0)
      expect(overviewAsOps.body.complianceCaseCount).toBe(1)
      expect([auditAsOps.body.rows.length, auditAsCompliance.body.rows.length > 0]).toStrictEqual([0, true])
    })

    it('is returned by a compliance proposal and a second compliance reviewer, with no resend allowed', async () => {
      const h = await start()
      const { id: caseId, paymentId } = await openCaseOf(h, REGULATORY_ACCOUNT, SMALL_AMOUNT)
      const base = { confidence: 'high', reasoning: 'Compliance decision', evidenceRefs: [] }
      const returnToSender = { ...base, action: 'return_to_sender', params: {} }
      const resend = { ...base, action: 'resend_corrected', params: { creditorName: 'Hans Becker GmbH' } }

      const asCompliance = await h.api.get(`/api/cases/${caseId}`).set('cookie', cookieOf(COMPLIANCE_DANA))
      const resent = await act(h, COMPLIANCE_DANA, caseId, 'proposals', { ...KEY, proposal: resend })
      const asOps = await act(h, OPS_ANA, caseId, 'proposals', { ...KEY, proposal: returnToSender })
      const proposed = await act(h, COMPLIANCE_DANA, caseId, 'proposals', { ...KEY, proposal: returnToSender })
      const byAuthor = await act(h, COMPLIANCE_DANA, caseId, 'approve')
      const byOps = await act(h, OPS_BEN, caseId, 'approve')
      const approved = await act(h, COMPLIANCE_EVE, caseId, 'approve')

      expect([
        asCompliance.body.reviewerActions,
        resent.status,
        asOps.status,
        proposed.body.summary.status,
        byAuthor.status,
        byOps.status,
        approved.body.summary.status,
      ]).toStrictEqual([['return_to_sender', 'request_info'], 400, 404, 'needs_review', 403, 404, 'closed'])

      expect({
        customer: await balanceOf(h, 'acme_gmbh_eur'),
        suspense: await suspenseBalances(h),
        payment: await paymentStatusOf(h, paymentId),
      }).toStrictEqual({ customer: FUNDED, suspense: [0n, 0n], payment: 'resolved' })
    })
  })

  describe('a resend to a listed name proposed by ops', () => {
    it('is refused without naming the list entry, and the case moves to compliance, out of ops sight', async () => {
      const h = await start()
      const { id: caseId } = await openCaseOf(h, BAD_IBAN_ACCOUNT, SMALL_AMOUNT)
      const queue = h.queueFor('worker-1')
      const router = createCaseRouter({
        db: h.db,
        queue,
        logger: createLogger('silent'),
        llm: { ANTHROPIC_API_KEY: undefined, LLM_AGENT_MODEL: 'model' },
      })
      const claimed = await queue.claimNext()

      if (claimed !== undefined) await router.routeCase(claimed)
      const proposal = {
        action: 'resend_corrected',
        params: { creditorName: SANCTIONED_NAME },
        confidence: 'high',
        reasoning: 'The customer gave a new beneficiary',
        evidenceRefs: [],
      }

      const refused = await act(h, OPS_ANA, caseId, 'proposals', { ...KEY, proposal })
      const asOps = await h.api.get(`/api/cases/${caseId}`).set('cookie', cookieOf(OPS_ANA))
      const asCompliance = await h.api.get(`/api/cases/${caseId}`).set('cookie', cookieOf(COMPLIANCE_DANA))

      expect({
        refused: refused.status,
        namesEntry: JSON.stringify(refused.body).includes('SAMPLE'),
        asOps: asOps.status,
        route: asCompliance.body.summary.route,
        status: asCompliance.body.summary.status,
        reviewerActions: asCompliance.body.reviewerActions,
      }).toStrictEqual({
        refused: 400,
        namesEntry: false,
        asOps: 404,
        route: 'compliance',
        status: 'escalated',
        reviewerActions: ['return_to_sender'],
      })
    })
  })

  describe('ledger visibility', () => {
    it('hides the postings of a compliance case from ops, with and without ?caseId=, and shows them to compliance', async () => {
      const h = await start()

      await openCaseOf(h, CLOSED_ACCOUNT, SMALL_AMOUNT)
      const { id: caseId } = await openCaseOf(h, REGULATORY_ACCOUNT, SMALL_AMOUNT)

      const reasons = async (path: string, session: Session): Promise<string[]> => {
        const res = await h.api.get(path).set('cookie', cookieOf(session))
        const body = res.body as { transactions?: { reason: string }[] }

        return res.status === 200 ? (body.transactions ?? []).map((tx) => tx.reason) : [`status ${res.status}`]
      }
      const total = async (session: Session): Promise<unknown> =>
        ((await h.api.get('/api/ledger/transactions').set('cookie', cookieOf(session))).body as { total?: number })
          .total

      const opsAll = await reasons('/api/ledger/transactions', OPS_ANA)
      const opsCase = await reasons(`/api/ledger/transactions?caseId=${caseId}`, OPS_ANA)
      const complianceAll = await reasons('/api/ledger/transactions', COMPLIANCE_DANA)
      const complianceCase = await reasons(`/api/ledger/transactions?caseId=${caseId}`, COMPLIANCE_DANA)

      // The count is filtered like the rows, so ops can't learn how many compliance postings exist.
      expect([await total(OPS_ANA), await total(COMPLIANCE_DANA)]).toStrictEqual([4, 6])
      expect({ opsAll: opsAll.sort(), opsCase, complianceAll: complianceAll.length, complianceCase }).toStrictEqual({
        // the two funding postings and the control payment's hold and failure
        opsAll: ['payment_fail', 'payment_hold', 'payment_release', 'payment_release'],
        opsCase: ['status 404'],
        // plus the compliance payment's hold and failure; its funds stay held, so the case itself has no posting
        complianceAll: 6,
        complianceCase: [],
      })
    })

    it('finds the transactions of a case that is older than the first page of the ledger', async () => {
      const h = await start()
      const { id: caseId } = await openCaseOf(h, CLOSED_ACCOUNT, SMALL_AMOUNT)

      await processAll(h.processorFor('worker-1'))
      await act(h, OPS_ANA, caseId, 'approve')

      for (let index = 0; index < LEDGER_FILLER; index++) {
        await h.ledger.post({
          entries: [
            { accountId: accountIdSchema.parse('cobalt_bv_eur'), amount: toMinorUnits(-1n), currency: 'EUR' },
            { accountId: accountIdSchema.parse('bluebird_sas_eur'), amount: toMinorUnits(1n), currency: 'EUR' },
          ],
          idempotencyKey: `filler:${index}`,
          reason: 'payment_release',
        })
      }

      const res = await h.api.get(`/api/ledger/transactions?caseId=${caseId}`).set('cookie', cookieOf(OPS_ANA))

      expect(res.body.transactions.map((tx: { reason: string }) => tx.reason)).toStrictEqual(['fix_return_to_sender'])
    })
  })

  describe('reading a case', () => {
    it('writes nothing, and reports an invalid stored proposal without escalating the case', async () => {
      const h = await start()
      const { id: caseId } = await openCaseOf(h, CLOSED_ACCOUNT, SMALL_AMOUNT)

      await processAll(h.processorFor('worker-1'))

      await h.db
        .updateTable('proposals')
        .set({ source: 'agent', action: 'resend_corrected', params: { creditorAccount: '[IBAN:nobody]' } })
        .where('case_id', '=', caseId)
        .execute()

      const snapshot = async (): Promise<unknown> => ({
        cases: await h.db.selectFrom('cases').selectAll().where('id', '=', caseId).execute(),
        proposals: await h.db.selectFrom('proposals').selectAll().execute(),
        audit: await h.db.selectFrom('audit_log').select('id').execute(),
      })

      const before = await snapshot()

      const first = await h.api.get(`/api/cases/${caseId}`).set('cookie', cookieOf(OPS_ANA))
      const second = await h.api.get(`/api/cases/${caseId}`).set('cookie', cookieOf(OPS_ANA))

      expect(await snapshot()).toStrictEqual(before)

      expect([first.status, second.status, first.body.summary.status, first.body.proposal.status]).toStrictEqual([
        200,
        200,
        'needs_review',
        'open',
      ])

      expect(first.body.ledgerPreview).toStrictEqual({
        entries: [],
        policy: { type: 'policyBlocked', reason: expect.stringContaining('nobody') },
      })
    })
  })

  describe('the customer reply and payment replays', () => {
    it('names who entered the reply and caps its length', async () => {
      const h = await start(
        proposalResponse({
          action: 'request_info',
          params: { message: 'Please send the correct IBAN' },
          confidence: 'medium',
          reasoning: 'No corrected IBAN is known',
          evidenceRefs: [],
        }),
      )

      const { id: caseId } = await openCaseOf(h, BAD_IBAN_ACCOUNT, SMALL_AMOUNT)

      await processAll(h.processorFor('worker-1'))
      await act(h, OPS_ANA, caseId, 'approve')

      const tooLong = await act(h, OPS_BEN, caseId, 'reply', {
        ...KEY,
        text: 'x'.repeat(MAX_CUSTOMER_REPLY_LENGTH + 1),
      })

      const accepted = await act(h, OPS_BEN, caseId, 'reply', { ...KEY, text: 'x'.repeat(MAX_CUSTOMER_REPLY_LENGTH) })

      const audit = await h.api.get('/api/audit').set('cookie', cookieOf(OPS_ANA))

      expect([tooLong.status, accepted.status]).toStrictEqual([400, 200])
      expect(accepted.body.auditTrail.at(-1).actor).toBe('customer reply entered by Ben')
      expect(audit.body.rows.map((row: { event: string }) => row.event)).toContain('customer_replied')
    })

    it('answers 201 for a new payment and 200 when the same key comes again', async () => {
      const h = await start()

      const body = {
        idempotencyKey: 'replayed',
        rail: 'sepa',
        debitAccountId: 'acme_gmbh_eur',
        amount: '10000',
        currency: 'EUR',
        debtor: { name: 'Acme GmbH', account: 'DE00000000000000000099' },
        creditor: { name: 'Hans Becker', account: 'DE00000000000000000050' },
        remittanceText: 'Invoice 1',
      }

      const first = await h.api.post('/api/payments').set('cookie', cookieOf(OPS_ANA)).send(body)
      const again = await h.api.post('/api/payments').set('cookie', cookieOf(OPS_ANA)).send(body)

      expect([first.status, again.status, again.body.id]).toStrictEqual([201, 200, first.body.id])
    })
  })

  describe('a case processor that lost its lease', () => {
    it('is refused: nothing is written, and the current holder routes the case', async () => {
      const h = await start()
      const { id: caseId } = await openCaseOf(h, CLOSED_ACCOUNT, SMALL_AMOUNT)
      const stale = await h.queueFor('worker-a').claimNext()

      await h.db
        .updateTable('cases')
        .set({ lock_expires_at: new Date(0) })
        .where('id', '=', caseId)
        .execute()

      const current = await h.queueFor('worker-b').claimNext()

      if (stale === undefined || current === undefined) throw new Error('the case was not claimed')

      const refused = await h.routerFor('worker-a').routeCase(stale)
      const proposalsAfterRefusal = await countProposals(h)
      const routed = await h.routerFor('worker-b').routeCase(current)

      expect({
        refused,
        proposalsAfterRefusal,
        routed: routed.type,
        status: (await caseOf(h, await paymentOf(h, caseId))).status,
      }).toStrictEqual({
        refused: { type: 'caseLeaseLost' },
        proposalsAfterRefusal: 0,
        routed: 'caseProposed',
        status: 'needs_review',
      })
    })
  })
})
