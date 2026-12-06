import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import path from 'node:path'

import { sql } from 'kysely'
import { afterAll, describe, expect, it, vi } from 'vitest'

import { AuditLogRepository } from '../../../src/cases/audit-log.repository'
import { CaseOpenerRepository } from '../../../src/cases/case-opener.repository'
import { decideRoute } from '../../../src/rules/evaluate-rules/evaluate-rules'
import { MAX_ATTEMPTS, CASE_LEASE_MS } from '../../../src/cases/case-store.types'
import { CaseRepository } from '../../../src/cases/case.repository'
import { CaseProcessor } from '../../../src/case-processor/case-processor'
import { runCaseProcessorLoop } from '../../../src/case-processor/case-processor-loop'
import { installShutdown } from '../../../src/case-processor/case-processor-shutdown'
import { GatewayEvent } from '../../../src/gateway/proposals/gateway-event.consts'
import { PostgresCaseQueue } from '../../../src/case-processor/case-queue'
import { createDatabase } from '../../../src/db/database'
import { createPool } from '../../../src/db/create-pool'
import { createLogger } from '../../../src/logger/logger'
import { SepaReasonCode } from '../../../contract/rails/reason-codes'
import { MockClock } from '../../../src/testing/mocks/mock-clock'
import { MockCaseRouter } from '../../../src/testing/mocks/mock-case-router'
import { CaseStatus } from '../../../contract/cases/case-enums.consts'
import { paymentIdSchema } from '../../../contract/ids/entity-ids.types'
import { PaymentEventType, PaymentStatus } from '../../../contract/payments/payment.types'
import { TestDatabases } from '../ledger/test-database'
import { EscalatingCaseRouter, NO_ROUTER_REASON } from './escalating-case-router'

import type { Database } from '../../../src/db/database'
import type { CaseRouter } from '../../../src/cases/case-router.types'
import type { CaseId } from '../../../contract/ids/entity-ids.types'

const databaseUrl = process.env['DATABASE_URL'] ?? 'postgres://app:app@localhost:5432/app'
const CUSTOMER = 'acme_gmbh_eur'
const OPENED_AT = new Date('2026-03-10T12:00:00.000Z')
const CASE_COUNT = 8
const SHUTDOWN_WAIT_MS = 20_000

const escalatedOutcome = { type: 'caseEscalated', reason: 'test' } as const

interface Setup {
  readonly db: Database
  readonly url: string
  readonly cases: CaseRepository
  openCase(): Promise<CaseId>
  processorFor(workerId: string, router: CaseRouter): CaseProcessor
}

const SESSION_SECRET = 'x'.repeat(32)
const logger = createLogger('silent')

const databases = new TestDatabases(databaseUrl)
afterAll(() => databases.dropAll())

async function insertFailedPayment(db: Database): Promise<ReturnType<typeof paymentIdSchema.parse>> {
  const id = randomUUID()

  await db
    .insertInto('payments')
    .values({
      id,
      idempotency_key: id,
      rail: 'sepa',
      status: PaymentStatus.Failed,
      amount: 10_000n,
      currency: 'EUR',
      debit_account_id: CUSTOMER,
      debtor_name: 'Acme GmbH',
      debtor_account: 'DE00000000000000000099',
      creditor_name: 'Hans Becker',
      creditor_account: 'FR1420041010050500013M02606',
      remittance_text: 'Invoice 42',
      created_at: OPENED_AT,
      settled_at: null,
    })
    .execute()

  await db
    .insertInto('payment_events')
    .values({
      id: `${id}:failure`,
      payment_id: id,
      type: PaymentEventType.Failed,
      reason_code: SepaReasonCode.ClosedAccount,
      occurred_at: OPENED_AT,
    })
    .execute()

  return paymentIdSchema.parse(id)
}

async function setup(): Promise<Setup> {
  const { db } = await databases.create()
  const name = (await sql<{ name: string }>`select current_database() as name`.execute(db)).rows[0]?.name ?? ''
  const url = new URL(databaseUrl)

  url.pathname = `/${name}`
  const opener = new CaseOpenerRepository(db, new MockClock(OPENED_AT), decideRoute)

  return {
    db,
    url: url.toString(),
    cases: new CaseRepository(db),
    openCase: async () => (await opener.openCase(await insertFailedPayment(db))).caseId,
    processorFor: (workerId, router) =>
      new CaseProcessor(new PostgresCaseQueue(db, { workerId, leaseMs: CASE_LEASE_MS }), router, logger),
  }
}

/** Holds the first case of each party until all parties hold one, so the processors provably contend. */
class Barrier {
  constructor(private readonly _parties: number) {}

  public holdFirstCase(router: CaseRouter): CaseRouter {
    let first = true

    return {
      routeCase: async (claimed) => {
        if (first) {
          first = false
          if (++this._arrived === this._parties) this._open()
          await this._opened
        }

        return router.routeCase(claimed)
      },
    }
  }

  private _arrived = 0
  private _open: () => void = () => undefined
  private readonly _opened = new Promise<void>((resolve) => (this._open = resolve))
}

/** Simulates a lease that ran out (a crashed case processor). */
async function expireLease(db: Database, caseId: CaseId): Promise<void> {
  await sql`update cases set lock_expires_at = now() - interval '1 second' where id = ${caseId}`.execute(db)
}

describe('case processor against Postgres', () => {
  describe('two processors racing', () => {
    it('route every case exactly once, with no case shared', async () => {
      const { db, openCase, processorFor } = await setup()
      const opened = await Promise.all(Array.from({ length: CASE_COUNT }, openCase))
      const barrier = new Barrier(2)
      const routerA = new MockCaseRouter(() => escalatedOutcome)
      const routerB = new MockCaseRouter(() => escalatedOutcome)

      const drain = async (processor: CaseProcessor): Promise<void> => {
        while (await processor.processNext()) continue
      }

      await Promise.all([
        drain(processorFor('worker-a', barrier.holdFirstCase(routerA))),
        drain(processorFor('worker-b', barrier.holdFirstCase(routerB))),
      ])

      expect(routerA.routed.length).toBeGreaterThan(0)
      expect(routerB.routed.length).toBeGreaterThan(0)

      const routed = [...routerA.routed, ...routerB.routed].map((claimed) => claimed.caseId)

      expect(routed.toSorted()).toStrictEqual(opened.toSorted())
      expect(routerA.routed.every((claimed) => claimed.lockedBy === 'worker-a')).toBe(true)
      expect(routerB.routed.every((claimed) => claimed.lockedBy === 'worker-b')).toBe(true)

      expect(await db.selectFrom('cases').select('attempts').execute()).toStrictEqual(
        opened.map(() => ({ attempts: 1 })),
      )
    })

    it('give each of two cases to a different processor when both poll at once', async () => {
      const { openCase, processorFor } = await setup()

      await openCase()
      await openCase()
      const routerA = new MockCaseRouter(() => escalatedOutcome)
      const routerB = new MockCaseRouter(() => escalatedOutcome)

      await Promise.all([
        processorFor('worker-a', routerA).processNext(),
        processorFor('worker-b', routerB).processNext(),
      ])

      expect([routerA.routed.length, routerB.routed.length]).toStrictEqual([1, 1])
      expect(routerA.routed[0]?.caseId).not.toBe(routerB.routed[0]?.caseId)
    })
  })

  describe('a processor killed mid-case', () => {
    it('leaves the case alone until the lease expires, then another processor reclaims and finishes it once', async () => {
      const { db, cases, openCase, processorFor } = await setup()
      const caseId = await openCase()
      const crashed = new PostgresCaseQueue(db, { workerId: 'crashed', leaseMs: CASE_LEASE_MS })

      expect((await crashed.claimNext())?.caseId).toBe(caseId)

      const finishing = new MockCaseRouter(() => escalatedOutcome)
      const survivor = processorFor('survivor', finishing)

      expect(await survivor.processNext()).toBe(false)

      await expireLease(db, caseId)

      expect(await survivor.processNext()).toBe(true)
      expect(await survivor.processNext()).toBe(false)

      expect(finishing.routed).toHaveLength(1)
      expect(finishing.routed[0]).toMatchObject({ caseId, lockedBy: 'survivor', attempts: 2 })

      const finished = await cases.transition({
        caseId,
        from: CaseStatus.Processing,
        to: CaseStatus.Escalated,
        lockedBy: 'crashed',
      })

      expect(finished).toBe(false)
      expect((await cases.findCase(caseId))?.lockedBy).toBe('survivor')
    })
  })

  describe('a case claimed more than MAX_ATTEMPTS times', () => {
    it('is escalated with an audit entry and never routed', async () => {
      const { db, cases, openCase, processorFor } = await setup()
      const caseId = await openCase()
      const router = new MockCaseRouter(() => escalatedOutcome)
      const crashing = new PostgresCaseQueue(db, { workerId: 'crashing', leaseMs: CASE_LEASE_MS })

      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        expect((await crashing.claimNext())?.attempts).toBe(attempt)

        await expireLease(db, caseId)
      }

      expect(await processorFor('guard', router).processNext()).toBe(true)

      expect(router.routed).toStrictEqual([])
      expect(await cases.findCase(caseId)).toMatchObject({ status: CaseStatus.Escalated, attempts: MAX_ATTEMPTS + 1 })

      const audit = await new AuditLogRepository(db).listForCase(caseId)

      expect(audit.at(-1)).toMatchObject({ actor: 'guard', event: 'case_escalated', decision: 'allowed' })
    })
  })

  describe('a router that throws', () => {
    it('releases the case at once, and attempts bound the retries by escalation', async () => {
      const { db, cases, openCase, processorFor } = await setup()
      const caseId = await openCase()

      const router = new MockCaseRouter(() => {
        throw new Error('router crashed')
      })

      const processor = processorFor('worker', router)

      expect(await processor.processNext()).toBe(true)
      expect(await cases.findCase(caseId)).toMatchObject({ status: CaseStatus.Processing, attempts: 1 })

      for (let retry = 2; retry <= MAX_ATTEMPTS; retry++) expect(await processor.processNext()).toBe(true)

      expect(router.routed.map((claimed) => claimed.attempts)).toStrictEqual([1, 2, 3])

      expect(await processor.processNext()).toBe(true)
      expect(await processor.processNext()).toBe(false)
      expect(router.routed).toHaveLength(MAX_ATTEMPTS)
      expect(await cases.findCase(caseId)).toMatchObject({ status: CaseStatus.Escalated, attempts: MAX_ATTEMPTS + 1 })
      expect((await new AuditLogRepository(db).listForCase(caseId)).at(-1)?.event).toBe('case_escalated')
    })
  })

  describe('releaseCase', () => {
    it('ends the lease of the holder only, keeping status and attempts', async () => {
      const { db, cases, openCase } = await setup()
      const caseId = await openCase()
      const queue = new PostgresCaseQueue(db, { workerId: 'holder', leaseMs: CASE_LEASE_MS })
      const claimed = await queue.claimNext()

      if (claimed === undefined) throw new Error('nothing claimed')

      expect(await cases.releaseCase({ caseId, lockedBy: 'someone-else' })).toBe(false)
      expect(await queue.claimNext()).toBeUndefined()
      expect(await cases.releaseCase(claimed)).toBe(true)

      expect(await cases.findCase(caseId)).toMatchObject({ status: CaseStatus.Processing, attempts: 1 })

      expect(await new PostgresCaseQueue(db, { workerId: 'next', leaseMs: CASE_LEASE_MS }).claimNext()).toMatchObject({
        caseId,
        lockedBy: 'next',
        attempts: 2,
      })
    })
  })

  describe('the placeholder router', () => {
    it('escalates the case for real with an audit entry', async () => {
      const { db, cases, openCase } = await setup()
      const caseId = await openCase()
      const queue = new PostgresCaseQueue(db, { workerId: 'worker', leaseMs: CASE_LEASE_MS })
      const processor = new CaseProcessor(queue, new EscalatingCaseRouter(queue), logger)

      expect(await processor.processNext()).toBe(true)

      expect(await cases.findCase(caseId)).toMatchObject({ status: CaseStatus.Escalated })

      expect((await new AuditLogRepository(db).listForCase(caseId)).at(-1)).toMatchObject({
        actor: 'worker',
        event: 'case_escalated',
        reason: NO_ROUTER_REASON,
      })
    })
  })

  describe('SIGTERM while a case is in flight', () => {
    it('stops claiming, lets the case finish, then closes the pool and exits 0', async () => {
      const { url, db, openCase } = await setup()

      await openCase()
      await openCase()
      const pool = createPool(url)
      const stop = new AbortController()
      let finishCase: () => void = () => undefined
      const caseFinished = new Promise<void>((resolve) => (finishCase = resolve))
      const router = new MockCaseRouter(() => escalatedOutcome)

      const slowRouter: CaseRouter = {
        routeCase: async (claimed) => {
          await caseFinished
          return router.routeCase(claimed)
        },
      }

      const queue = new PostgresCaseQueue(createDatabase(pool), { workerId: 'w', leaseMs: CASE_LEASE_MS })
      const processor = new CaseProcessor(queue, slowRouter, logger)
      const loop = runCaseProcessorLoop(processor, stop.signal, logger)
      const listeners = new Map<string, () => void>()
      const exits: number[] = []

      installShutdown(
        {
          stop,
          loopDone: () => loop,
          releaseInFlight: () => processor.releaseInFlight(),
          closeDatabase: () => pool.end(),
        },
        {
          on: (event, listener) => listeners.set(event, listener),
          exit: (code) => (exits.push(code), undefined as never),
        },
        logger,
      )

      await vi.waitFor(async () => {
        const claimed = await db.selectFrom('cases').select('id').where('status', '=', CaseStatus.Processing).execute()

        expect(claimed).toHaveLength(1)
      })

      listeners.get('SIGTERM')?.()
      finishCase()
      await vi.waitFor(() => expect(exits).toStrictEqual([0]))

      expect(router.routed).toHaveLength(1)
      expect(pool.ended).toBe(true)

      const unclaimed = await db.selectFrom('cases').select('id').where('status', '=', CaseStatus.New).execute()

      expect(unclaimed).toHaveLength(1)
    })
  })

  describe('the real process', () => {
    it('routes a case with the real router (a rule proposal), then exits 0 on SIGTERM after closing its pool', async () => {
      const { url, db, openCase } = await setup()
      const caseId = await openCase()

      const child = spawn(
        path.join(import.meta.dirname, '../../../node_modules/.bin/tsx'),
        [path.join(import.meta.dirname, '../../../src/case-processor/main.ts')],
        {
          env: {
            NODE_ENV: 'test',
            PATH: process.env['PATH'] ?? '',
            DATABASE_URL: url,
            SESSION_SECRET,
            LOG_LEVEL: 'info',
          },
          stdio: ['ignore', 'ignore', 'inherit'],
        },
      )

      const exit = new Promise<number | null>((resolve) => {
        child.once('exit', (code: number | null) => resolve(code))
      })

      try {
        await vi.waitFor(
          async () => {
            const row = await db
              .selectFrom('cases')
              .select(['status', 'locked_by'])
              .where('id', '=', caseId)
              .executeTakeFirst()

            expect(row?.status).toBe(CaseStatus.NeedsReview)
          },
          { timeout: SHUTDOWN_WAIT_MS, interval: 200 },
        )

        child.kill('SIGTERM')

        expect(await exit).toBe(0)

        const audit = await new AuditLogRepository(db).listForCase(caseId)

        expect(audit.at(-1)).toMatchObject({ event: GatewayEvent.ProposalSubmitted, actor: 'rules' })
      } finally {
        child.kill('SIGKILL')
      }
    })
  })
})
