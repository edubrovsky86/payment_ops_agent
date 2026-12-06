import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

import { sql } from 'kysely'
import { afterAll, describe, expect, it } from 'vitest'

import { AuditLogRepository, CaseRepository } from '../../../src/cases'
import { CaseNotOpenableError } from '../../../src/cases/case.errors'
import { CaseOpenerRepository } from '../../../src/cases/caseOpener.repository'
import { decideRoute } from '../../../src/rules/evaluateRules/evaluateRules'
import { CaseViewRepository } from '../../../src/server/cases/caseView.repository'
import { InvalidCaseTransitionError } from '../../../src/cases/case.errors'
import { NotFoundError, ValidationError } from '../../../contract/errors/app.errors'
import { CaseListSort } from '../../../contract/api/caseListApi.types'
import { SepaReasonCode, StablecoinReasonCode } from '../../../contract/rails/reasonCodes'
import { SAMPLE_SANCTIONS_LIST } from '../../../src/screening/sanctionsList.consts'
import { describeCaseOpenerContract } from '../../../src/testing/mocks/contracts/caseOpenerContract'
import { MockClock } from '../../../src/testing/mocks/mockClock'
import { AuditDecision, CaseRoute, CaseStatus } from '../../../contract/cases/case.enums'
import { paymentIdSchema } from '../../../contract/ids/entityIds.types'
import { PaymentEventType, PaymentStatus } from '../../../contract/payments/payment.types'
import { TestDatabases } from '../ledger/testDatabase'

import type { Database } from '../../../src/db'
import type { CaseId, PaymentId } from '../../../contract/ids/entityIds.types'

const databaseUrl = process.env['DATABASE_URL'] ?? 'postgres://app:app@localhost:5432/app'
const CUSTOMER = 'acme_gmbh_eur'
const STABLECOIN_CUSTOMER = 'acme_gmbh_usdc'
const AMOUNT = 10_000n
/** More than the pool's 10 connections. */
const PARALLEL_CALLS = 25
const LEASE_MS = 60_000
const KNOWN_CREDITOR = 'DE-KNOWN'
const WORKER_A = 'worker-a'
const WORKER_B = 'worker-b'
const OPENED_AT = new Date('2026-03-10T12:00:00.000Z')
const SECOND_ATTEMPT = 2
const OLD_PAYMENT_AGE_MS = 400 * 86_400_000
const MINUTE_MS = 60_000
const RECENT_LIMIT = 20
const OTHER_PAYMENTS = 25
const LOCK_HOLD_MS = 100
const UNIQUE_VIOLATION = '23505'
const QUEUE_SIZE = 5

interface Setup {
  readonly db: Database
  readonly opener: CaseOpenerRepository
  readonly cases: CaseRepository
  readonly audit: AuditLogRepository
}

interface NewPayment {
  /** A failed stablecoin payment in USDC instead of the SEPA one. */
  readonly stablecoin?: boolean
  readonly status?: PaymentStatus
  readonly creditorName?: string
  readonly creditorAccount?: string
  readonly reasonCode?: SepaReasonCode
  readonly createdAt?: Date
  readonly settledAt?: Date
}

const databases = new TestDatabases(databaseUrl)

/** Five opened cases, read by the queue and audit read tests. */
interface SharedQueue {
  readonly db: Database
  readonly cases: CaseRepository
  readonly ids: readonly CaseId[]
  readonly payments: readonly PaymentId[]
}

afterAll(() => databases.dropAll())

async function setup(): Promise<Setup> {
  const { db } = await databases.create()
  const opener = new CaseOpenerRepository(db, new MockClock(OPENED_AT), decideRoute)

  return { db, opener, cases: new CaseRepository(db), audit: new AuditLogRepository(db) }
}

async function insertPayment(db: Database, options: NewPayment = {}): Promise<PaymentId> {
  const id = randomUUID()
  const status = options.status ?? PaymentStatus.Failed

  await db
    .insertInto('payments')
    .values({
      id,
      idempotency_key: id,
      rail: options.stablecoin ? 'stablecoin' : 'sepa',
      status,
      amount: AMOUNT,
      currency: options.stablecoin ? 'USDC' : 'EUR',
      debit_account_id: options.stablecoin ? STABLECOIN_CUSTOMER : CUSTOMER,
      debtor_name: 'Acme GmbH',
      debtor_account: 'DE00000000000000000099',
      creditor_name: options.creditorName ?? 'Hans Becker',
      creditor_account: options.creditorAccount ?? 'FR1420041010050500013M02606',
      remittance_text: 'Invoice 42',
      created_at: options.createdAt ?? OPENED_AT,
      settled_at: options.settledAt ?? null,
    })
    .execute()

  await db
    .insertInto('payment_events')
    .values({
      id: `${id}:failure`,
      payment_id: id,
      type: status === PaymentStatus.Created ? PaymentEventType.Created : PaymentEventType.Failed,
      reason_code: options.stablecoin
        ? StablecoinReasonCode.WrongNetwork
        : (options.reasonCode ?? SepaReasonCode.ClosedAccount),
      occurred_at: OPENED_AT,
    })
    .execute()

  return paymentIdSchema.parse(id)
}

async function openCase(setupResult: Setup, options: NewPayment = {}): Promise<CaseId> {
  const paymentId = await insertPayment(setupResult.db, options)

  return (await setupResult.opener.openCase(paymentId)).caseId
}

describeCaseOpenerContract('CaseOpenerRepository', async () => {
  const { db, opener } = await setup()

  return { opener, failedPayments: [await insertPayment(db), await insertPayment(db)] as const }
})

describe('CaseOpenerRepository', () => {
  describe('openCase', () => {
    it('opens one case with its evidence and one audit entry, and returns the same case on a replay', async () => {
      const { db, opener, cases, audit } = await setup()

      const prior = await insertPayment(db, {
        status: PaymentStatus.Settled,
        createdAt: new Date('2026-03-09T12:00:00.000Z'),
        settledAt: new Date('2026-03-09T12:00:05.000Z'),
      })

      const paymentId = await insertPayment(db)

      const first = await opener.openCase(paymentId)
      const replay = await opener.openCase(paymentId)

      expect(replay).toStrictEqual({ caseId: first.caseId, created: false })
      expect(first.created).toBe(true)

      const record = await cases.findCase(first.caseId)

      expect(record).toMatchObject({
        id: first.caseId,
        paymentId,
        status: CaseStatus.New,
        route: CaseRoute.Rules,
        attempts: 0,
      })

      expect(record?.evidence).toMatchObject({
        caseId: first.caseId,
        route: CaseRoute.Rules,
        failureReasonCode: SepaReasonCode.ClosedAccount,
        payment: { id: paymentId, amount: AMOUNT, status: PaymentStatus.Failed },
        events: [{ type: PaymentEventType.Failed, reasonCode: SepaReasonCode.ClosedAccount }],
        debtorAccount: { accountId: CUSTOMER, currency: 'EUR' },
        priorPayments: [{ id: prior, status: PaymentStatus.Settled, settledAt: '2026-03-09T12:00:05.000Z' }],
        customerMessages: [],
        caseHistory: [{ at: OPENED_AT.toISOString(), description: 'Case opened on route rules' }],
      })

      expect(await audit.listForCase(first.caseId)).toStrictEqual([
        {
          caseId: first.caseId,
          actor: 'system',
          event: 'case_opened',
          decision: AuditDecision.Allowed,
          reason: 'Case opened on route rules',
        },
      ])
    })

    it('opens exactly one case when many callers open the same payment at once', async () => {
      const { db, opener, audit } = await setup()
      const paymentId = await insertPayment(db)

      const results = await Promise.all(Array.from({ length: PARALLEL_CALLS }, () => opener.openCase(paymentId)))

      expect(new Set(results.map((result) => result.caseId)).size).toBe(1)
      expect(results.filter((result) => result.created)).toHaveLength(1)

      const rows = await db.selectFrom('cases').select('id').execute()

      expect(rows).toHaveLength(1)
      expect(await audit.listForCase(results[0]?.caseId as CaseId)).toHaveLength(1)
    })

    it('routes a sanctions near-match to compliance and starts it escalated', async () => {
      const setupResult = await setup()
      const name = SAMPLE_SANCTIONS_LIST[0]?.name ?? ''

      const caseId = await openCase(setupResult, { creditorName: name })

      const record = await setupResult.cases.findCase(caseId)

      expect([record?.status, record?.route]).toStrictEqual([CaseStatus.Escalated, CaseRoute.Compliance])
      expect(await setupResult.cases.claimNext({ workerId: WORKER_A, leaseMs: LEASE_MS })).toBeUndefined()

      expect((await setupResult.audit.listForCase(caseId)).map((entry) => entry.event)).toStrictEqual([
        'case_opened',
        'case_escalated',
      ])
    })

    it('includes the recent payments and every settled payment to the same creditor account', async () => {
      const { db, opener, cases } = await setup()

      const known = await insertPayment(db, {
        status: PaymentStatus.Settled,
        creditorAccount: KNOWN_CREDITOR,
        createdAt: new Date(OPENED_AT.getTime() - OLD_PAYMENT_AGE_MS),
      })

      const others: PaymentId[] = []

      for (let minute = 1; minute <= OTHER_PAYMENTS; minute += 1) {
        others.push(
          await insertPayment(db, {
            status: PaymentStatus.Settled,
            creditorAccount: `DE-OTHER-${minute}`,
            createdAt: new Date(OPENED_AT.getTime() - minute * MINUTE_MS),
          }),
        )
      }

      const paymentId = await insertPayment(db, { creditorAccount: KNOWN_CREDITOR })

      const { caseId } = await opener.openCase(paymentId)

      const prior = (await cases.findCase(caseId))?.evidence.priorPayments.map((payment) => payment.id)

      expect(prior).toStrictEqual([...others.slice(0, RECENT_LIMIT), known])
    })

    it('routes a failure no rule covers to the agent', async () => {
      const setupResult = await setup()

      const caseId = await openCase(setupResult, { reasonCode: SepaReasonCode.NameMismatch })

      expect((await setupResult.cases.findCase(caseId))?.route).toBe(CaseRoute.Agent)
    })

    it('refuses a payment that has not failed and one that does not exist', async () => {
      const { db, opener } = await setup()
      const created = await insertPayment(db, { status: PaymentStatus.Created })

      await expect(opener.openCase(created)).rejects.toThrow(CaseNotOpenableError)
      await expect(opener.openCase(paymentIdSchema.parse('missing'))).rejects.toThrow(NotFoundError)
      expect(await db.selectFrom('cases').select('id').execute()).toHaveLength(0)
    })
  })
})

describe('CaseRepository', () => {
  describe('claimNext', () => {
    it('gives two racing claimers one winner each case and sets the lease', async () => {
      const setupResult = await setup()
      const caseId = await openCase(setupResult)

      const claims = await Promise.all([
        setupResult.cases.claimNext({ workerId: WORKER_A, leaseMs: LEASE_MS }),
        setupResult.cases.claimNext({ workerId: WORKER_B, leaseMs: LEASE_MS }),
      ])

      const winners = claims.filter((claim) => claim !== undefined)

      expect(winners).toHaveLength(1)
      expect(winners[0]).toMatchObject({ caseId, attempts: 1 })

      const record = await setupResult.cases.findCase(caseId)

      expect(record).toMatchObject({ status: CaseStatus.Processing, lockedBy: winners[0]?.lockedBy, attempts: 1 })
      expect(record?.leaseExpiresAt).toBeInstanceOf(Date)
    })

    it('hands many cases to many claimers once each', async () => {
      const setupResult = await setup()
      const opened = await Promise.all(Array.from({ length: PARALLEL_CALLS }, () => openCase(setupResult)))

      const claims = await Promise.all(
        opened.map((_, index) => setupResult.cases.claimNext({ workerId: `worker-${index}`, leaseMs: LEASE_MS })),
      )

      expect(new Set(claims.map((claim) => claim?.caseId)).size).toBe(PARALLEL_CALLS)
      expect(await setupResult.cases.claimNext({ workerId: WORKER_A, leaseMs: LEASE_MS })).toBeUndefined()
    })

    it('does not give out a case while its lease is alive, and reclaims it once the lease expired', async () => {
      const setupResult = await setup()
      const caseId = await openCase(setupResult)

      await setupResult.cases.claimNext({ workerId: WORKER_A, leaseMs: LEASE_MS })

      const whileLeased = await setupResult.cases.claimNext({ workerId: WORKER_B, leaseMs: LEASE_MS })

      await setupResult.db
        .updateTable('cases')
        .set({ lock_expires_at: sql<Date>`now() - interval '1 second'` })
        .where('id', '=', caseId)
        .execute()

      const afterExpiry = await setupResult.cases.claimNext({ workerId: WORKER_B, leaseMs: LEASE_MS })

      expect(whileLeased).toBeUndefined()
      expect(afterExpiry).toMatchObject({ caseId, lockedBy: WORKER_B, attempts: SECOND_ATTEMPT })
    })
  })

  describe('claimNext while another transaction holds the row', () => {
    it('skips the locked case at once instead of waiting', async () => {
      const setupResult = await setup()
      const caseId = await openCase(setupResult)

      const claim = await setupResult.db.transaction().execute(async (trx) => {
        await trx.selectFrom('cases').select('id').where('id', '=', caseId).forUpdate().execute()
        return setupResult.cases.claimNext({ workerId: WORKER_A, leaseMs: LEASE_MS })
      })

      expect(claim).toBeUndefined()
      expect(await setupResult.cases.claimNext({ workerId: WORKER_A, leaseMs: LEASE_MS })).toMatchObject({ caseId })
    })
  })

  describe('transition', () => {
    it('rejects a writer that waited for a lock the winner held while changing the status', async () => {
      const setupResult = await setup()
      const caseId = await openCase(setupResult)

      await setupResult.cases.claimNext({ workerId: WORKER_A, leaseMs: LEASE_MS })
      const change = { caseId, from: CaseStatus.Processing, lockedBy: WORKER_A }

      const stale = await setupResult.db.transaction().execute(async (trx) => {
        const winner = await new CaseRepository(trx).transition({ ...change, to: CaseStatus.NeedsReview })
        const loser = setupResult.cases.transition({ ...change, to: CaseStatus.Escalated })

        await sleep(LOCK_HOLD_MS)

        return { winner, loser }
      })

      expect([stale.winner, await stale.loser]).toStrictEqual([true, false])
      expect((await setupResult.cases.findCase(caseId))?.status).toBe(CaseStatus.NeedsReview)
    })

    it('restarts the attempts after a customer reply and after a human proposal', async () => {
      const setupResult = await setup()
      const caseId = await openCase(setupResult)
      const { cases } = setupResult

      await cases.claimNext({ workerId: WORKER_A, leaseMs: LEASE_MS })
      await cases.transition({ caseId, from: CaseStatus.Processing, to: CaseStatus.NeedsReview, lockedBy: WORKER_A })
      await cases.transition({ caseId, from: CaseStatus.NeedsReview, to: CaseStatus.AwaitingInfo })

      expect((await cases.findCase(caseId))?.attempts).toBe(1)

      await cases.transition({ caseId, from: CaseStatus.AwaitingInfo, to: CaseStatus.New })
      const afterReply = (await cases.findCase(caseId))?.attempts

      await cases.claimNext({ workerId: WORKER_A, leaseMs: LEASE_MS })
      await cases.transition({ caseId, from: CaseStatus.Processing, to: CaseStatus.Escalated, lockedBy: WORKER_A })
      const beforeHuman = (await cases.findCase(caseId))?.attempts

      await cases.transition({ caseId, from: CaseStatus.Escalated, to: CaseStatus.NeedsReview })

      expect([afterReply, beforeHuman, (await cases.findCase(caseId))?.attempts]).toStrictEqual([0, 1, 0])
    })

    it('lets one of two writers that read the same status win, and clears the lease', async () => {
      const setupResult = await setup()
      const caseId = await openCase(setupResult)

      await setupResult.cases.claimNext({ workerId: WORKER_A, leaseMs: LEASE_MS })
      const change = { caseId, from: CaseStatus.Processing, lockedBy: WORKER_A }

      const results = await Promise.all([
        setupResult.cases.transition({ ...change, to: CaseStatus.NeedsReview }),
        setupResult.cases.transition({ ...change, to: CaseStatus.Escalated }),
      ])

      expect(results.filter(Boolean)).toHaveLength(1)

      const record = await setupResult.cases.findCase(caseId)

      expect(record?.lockedBy).toBeUndefined()
      expect([CaseStatus.NeedsReview, CaseStatus.Escalated]).toContain(record?.status)
    })

    it('rejects a stale writer: wrong status, or a processor that lost the lease', async () => {
      const setupResult = await setup()
      const caseId = await openCase(setupResult)

      await setupResult.cases.claimNext({ workerId: WORKER_A, leaseMs: LEASE_MS })

      await setupResult.db
        .updateTable('cases')
        .set({ lock_expires_at: sql<Date>`now() - interval '1 second'` })
        .where('id', '=', caseId)
        .execute()

      await setupResult.cases.claimNext({ workerId: WORKER_B, leaseMs: LEASE_MS })

      const lostLease = await setupResult.cases.transition({
        caseId,
        from: CaseStatus.Processing,
        to: CaseStatus.NeedsReview,
        lockedBy: WORKER_A,
      })

      const wrongStatus = await setupResult.cases.transition({
        caseId,
        from: CaseStatus.NeedsReview,
        to: CaseStatus.Closed,
      })

      expect([lostLease, wrongStatus]).toStrictEqual([false, false])
      expect((await setupResult.cases.findCase(caseId))?.status).toBe(CaseStatus.Processing)
    })

    it('refuses a change outside the table and a lease-less change out of processing', async () => {
      const setupResult = await setup()
      const caseId = await openCase(setupResult)

      await expect(
        setupResult.cases.transition({ caseId, from: CaseStatus.New, to: CaseStatus.Closed }),
      ).rejects.toThrow(InvalidCaseTransitionError)

      await expect(
        setupResult.cases.transition({ caseId, from: CaseStatus.Processing, to: CaseStatus.Escalated }),
      ).rejects.toThrow(ValidationError)

      await expect(
        setupResult.cases.transition({
          caseId,
          from: CaseStatus.Escalated,
          to: CaseStatus.NeedsReview,
          lockedBy: WORKER_A,
        }),
      ).rejects.toThrow(ValidationError)
    })
  })
})

/** One database for both reads (each test database holds connections until the file ends). */
let shared: Promise<SharedQueue> | undefined

/** Five cases a minute apart, the newest escalated and the one before it closed. Read-only after this. */
async function buildQueue(): Promise<SharedQueue> {
  const setupResult = await setup()
  const ids: CaseId[] = []
  const payments: PaymentId[] = []

  for (let index = 0; index < QUEUE_SIZE; index += 1) {
    const paymentId = await insertPayment(setupResult.db)
    const caseId = (await setupResult.opener.openCase(paymentId)).caseId

    payments.push(paymentId)

    await setupResult.db
      .updateTable('cases')
      .set({ created_at: new Date(OPENED_AT.getTime() + index * MINUTE_MS), status: CaseStatus.NeedsReview })
      .where('id', '=', caseId)
      .execute()
    ids.push(caseId)
  }
  await setupResult.db.updateTable('cases').set({ status: CaseStatus.Escalated }).where('id', '=', ids[4]!).execute()
  await setupResult.db.updateTable('cases').set({ status: CaseStatus.Closed }).where('id', '=', ids[3]!).execute()

  return { db: setupResult.db, cases: setupResult.cases, ids, payments }
}

function queue(): Promise<SharedQueue> {
  shared ??= buildQueue()

  return shared
}

describe('CaseRepository queue reads', () => {
  it('pages the queue oldest or newest first, without overlap', async () => {
    const { cases, ids } = await queue()
    const page = async (sort: 'oldest' | 'newest', offset: number): Promise<readonly CaseId[]> =>
      (await cases.listCases({}, { sort, limit: 2, offset })).map((record) => record.id)

    expect([...(await page('oldest', 0)), ...(await page('oldest', 2)), ...(await page('oldest', 4))]).toStrictEqual(
      ids,
    )
    expect(await page('newest', 0)).toStrictEqual([ids[4], ids[3]])
  })

  it('counts the matching cases, and each status among the cases the other filters allow', async () => {
    const { cases } = await queue()

    expect(await cases.countCases({})).toBe(QUEUE_SIZE)
    expect(await cases.countCases({ status: CaseStatus.NeedsReview })).toBe(3)
    expect(await cases.countCases({ rail: 'stablecoin' })).toBe(0)
    expect(await cases.countByStatus({ rail: 'sepa' })).toStrictEqual({
      new: 0,
      processing: 0,
      needs_review: 3,
      awaiting_info: 0,
      escalated: 1,
      closed: 1,
    })
    expect(Object.values(await cases.countByStatus({ excludeRoute: CaseRoute.Rules })).every((n) => n === 0)).toBe(true)
  })

  it('filters by the rail of the payment behind each case', async () => {
    const setupResult = await setup()
    const sepa = await openCase(setupResult)
    const stablecoin = await openCase(setupResult, { stablecoin: true })
    const window = { sort: CaseListSort.Oldest, limit: 10, offset: 0 }
    const idsOn = async (rail: 'sepa' | 'stablecoin'): Promise<string[]> =>
      (await setupResult.cases.listCases({ rail }, window)).map((record) => record.id)

    expect({
      sepa: await idsOn('sepa'),
      stablecoin: await idsOn('stablecoin'),
      counted: await setupResult.cases.countCases({ rail: 'stablecoin' }),
    }).toStrictEqual({ sepa: [sepa], stablecoin: [stablecoin], counted: 1 })
  })
})

describe('CaseViewRepository audit reads', () => {
  it('pages the audit log newest first, counts it, and names the payment and actor of each entry', async () => {
    const { db, payments } = await queue()
    const views = new CaseViewRepository(db)

    const pages = [
      ...(await views.listAudit({}, { limit: 2, offset: 0 })),
      ...(await views.listAudit({}, { limit: 2, offset: 2 })),
      ...(await views.listAudit({}, { limit: 2, offset: 4 })),
    ]

    expect(pages.map((entry) => entry.paymentId)).toStrictEqual([...payments].reverse())
    expect(new Set(pages.map((entry) => entry.actor))).toStrictEqual(new Set(['system']))
    expect(await views.countAudit({})).toBe(QUEUE_SIZE)
    expect(await views.countAudit({ excludeRoute: CaseRoute.Rules })).toBe(0)
    expect(await views.listAudit({ excludeRoute: CaseRoute.Rules }, { limit: 2, offset: 0 })).toStrictEqual([])
  })
})

describe('case tables', () => {
  describe('proposals', () => {
    it('allows one open proposal per case, and a second once the first is superseded', async () => {
      const setupResult = await setup()
      const caseId = await openCase(setupResult)

      const insertProposal = (status: string): Promise<unknown> =>
        setupResult.db
          .insertInto('proposals')
          .values({
            id: randomUUID(),
            case_id: caseId,
            source: 'rules',
            status,
            action: 'return_to_sender',
            params: {},
            confidence: 'high',
            reasoning: 'Closed account',
            author: 'rules',
          })
          .execute()

      await insertProposal('open')

      await expect(insertProposal('open')).rejects.toMatchObject({ code: UNIQUE_VIOLATION })

      await setupResult.db.updateTable('proposals').set({ status: 'superseded' }).execute()

      await expect(insertProposal('open')).resolves.toBeDefined()
    })
  })

  describe('approvals', () => {
    it('allows one approval per reviewer per proposal', async () => {
      const setupResult = await setup()
      const caseId = await openCase(setupResult)
      const proposalId = randomUUID()

      await setupResult.db
        .insertInto('proposals')
        .values({
          id: proposalId,
          case_id: caseId,
          source: 'agent',
          status: 'open',
          action: 'request_info',
          params: { message: 'Please confirm the IBAN' },
          confidence: 'medium',
          reasoning: 'Name mismatch',
          author: 'agent',
          model: 'mock',
          prompt_version: 'v1',
        })
        .execute()

      const approve = (reviewer: string): Promise<unknown> =>
        setupResult.db
          .insertInto('approvals')
          .values({ id: randomUUID(), proposal_id: proposalId, reviewer, decision: 'approve' })
          .execute()

      await approve('reviewer-1')

      await expect(approve('reviewer-1')).rejects.toMatchObject({ code: UNIQUE_VIOLATION })
      await expect(approve('reviewer-2')).resolves.toBeDefined()

      const reject = (reviewer: string, note: string | null): Promise<unknown> =>
        setupResult.db
          .insertInto('approvals')
          .values({ id: randomUUID(), proposal_id: proposalId, reviewer, decision: 'reject', note })
          .execute()

      await expect(reject('reviewer-3', null)).rejects.toThrow(/approvals_reject_has_note/)
      await expect(reject('reviewer-3', ' \n\t ')).rejects.toThrow(/approvals_reject_has_note/)
      await expect(reject('reviewer-3', 'Wrong IBAN')).resolves.toBeDefined()

      await expect(setupResult.db.updateTable('approvals').set({ decision: 'reject' }).execute()).rejects.toThrow(
        'append-only',
      )
      await expect(setupResult.db.deleteFrom('approvals').execute()).rejects.toThrow('append-only')
      await expect(sql`TRUNCATE approvals`.execute(setupResult.db)).rejects.toThrow('append-only')
    })
  })

  describe('payment_events', () => {
    it('refuses updates and deletes', async () => {
      const setupResult = await setup()

      await openCase(setupResult)

      await expect(setupResult.db.updateTable('payment_events').set({ reason_code: null }).execute()).rejects.toThrow(
        'append-only',
      )
      await expect(setupResult.db.deleteFrom('payment_events').execute()).rejects.toThrow('append-only')
      await expect(sql`TRUNCATE payment_events`.execute(setupResult.db)).rejects.toThrow('append-only')
    })
  })

  describe('audit_log', () => {
    it('refuses updates and deletes', async () => {
      const setupResult = await setup()
      const caseId = await openCase(setupResult)

      await setupResult.audit.record({
        caseId,
        actor: 'reviewer-1',
        event: 'approve',
        decision: AuditDecision.Blocked,
        reason: 'Cannot approve own proposal',
      })

      await expect(setupResult.db.updateTable('audit_log').set({ reason: 'edited' }).execute()).rejects.toThrow(
        'append-only',
      )

      await expect(setupResult.db.deleteFrom('audit_log').execute()).rejects.toThrow('append-only')
      await expect(sql`TRUNCATE audit_log`.execute(setupResult.db)).rejects.toThrow('append-only')
      expect(await setupResult.audit.listForCase(caseId)).toHaveLength(2)
    })
  })
})
