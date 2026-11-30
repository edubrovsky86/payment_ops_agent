import { afterAll, afterEach, describe, expect, it } from 'vitest'
import request from 'supertest'

import { seedFunding } from '../../../db/seed/seedFunding'
import { SESSION_COOKIE_NAME, signSession } from '../../../src/auth'
import { createLogger } from '../../../src/logger'
import { createApp } from '../../../src/server/createApp'
import { createServerWiring } from '../../../src/server/serverWiring'
import { MAX_OPEN_CASES } from '../../../src/server/services/demoBatchLimits'
import { MockClock } from '../../../src/testing/mocks/mockClock'
import { Role } from '../../../src/types/role'
import { TestDatabases } from '../ledger/testDatabase'

import type { RequestHandler } from 'express'
import type { ServerWiring } from '../../../src/server/serverWiring'
import type { Database } from '../../../src/db'

const databaseUrl = process.env['DATABASE_URL'] ?? 'postgres://app:app@localhost:5432/app'
const databases = new TestDatabases(databaseUrl)
const SESSION_SECRET = 'demo-batch-test-secret-of-at-least-32-chars'
const PAST_ALL_DELAYS_MS = 1_000_000
const COOKIE = `${SESSION_COOKIE_NAME}=${signSession({ role: Role.Ops, displayName: 'Ana' }, SESSION_SECRET)}`
/** Cases of one demo batch once the rails have answered, and how many of them wait for the case processor (the 6 compliance cases start escalated). */
const CASES_PER_BATCH = 25
const NEW_CASES_PER_BATCH = 19

const wirings: ServerWiring[] = []
afterEach(async () => {
  for (const wiring of wirings.splice(0)) await wiring.stop()
})
afterAll(() => databases.dropAll())

async function start(): Promise<{ api: ReturnType<typeof request>; db: Database; settle: () => Promise<void> }> {
  const { db } = await databases.create()
  await seedFunding(db)
  const clock = new MockClock(new Date())
  const wiring = await createServerWiring({
    db,
    logger: createLogger('silent'),
    clock,
    auth: { sessionSecret: SESSION_SECRET, secureCookie: false },
  })
  wiring.start()
  wirings.push(wiring)
  const nextHandler: RequestHandler = (_req, res) => {
    res.send('next page')
  }
  const settle = async (): Promise<void> => {
    clock.advance(PAST_ALL_DELAYS_MS)
    await wiring.ticker.tick()
    await wiring.railEvents.drain()
  }
  return { api: request(createApp(wiring.services, nextHandler)), db, settle }
}

describe('POST /api/demo/batch', () => {
  describe('with the demo scenarios and the seeded funding', () => {
    it('makes the simulated rails fail the payments, opens the cases and keeps the ledger balanced', async () => {
      const { api, db, settle } = await start()

      const res = await api.post('/api/demo/batch').set('cookie', COOKIE).send({ batchId: 'click-1' })
      await settle()

      const cases = await db.selectFrom('cases').select(['route', 'status']).execute()
      const reasonCodes = await db
        .selectFrom('payment_events')
        .select('reason_code')
        .where('reason_code', 'is not', null)
        .distinct()
        .execute()
      const ledgerTotal = await db
        .selectFrom('ledger_entries')
        .select((eb) => eb.fn.sum<string>('amount').as('total'))
        .executeTakeFirstOrThrow()
      expect(res.body.paymentsCreated).toBeGreaterThanOrEqual(25)
      expect({ batchId: res.body.batchId, cases: cases.length }).toStrictEqual({
        batchId: 'click-1',
        cases: CASES_PER_BATCH,
      })
      expect([...new Set(cases.map((row) => row.route))].sort()).toStrictEqual(['agent', 'compliance', 'rules'])
      expect(reasonCodes.map((row) => row.reason_code).sort()).toStrictEqual(
        [
          'AB05',
          'AC01',
          'AC04',
          'AM04',
          'BE01',
          'DUPL',
          'MS03',
          'NARR',
          'RR04',
          'SC_ADDRESS_FLAGGED',
          'SC_WRONG_NETWORK',
        ].sort(),
      )
      expect(BigInt(ledgerTotal.total)).toBe(0n)
    })

    it('creates nothing twice when the same batch id is sent again', async () => {
      const { api, db, settle } = await start()

      await api.post('/api/demo/batch').set('cookie', COOKIE).send({ batchId: 'click-1' })
      const replay = await api.post('/api/demo/batch').set('cookie', COOKIE).send({ batchId: 'click-1' })
      await settle()

      const payments = await db.selectFrom('payments').select('id').execute()
      expect(replay.body).toStrictEqual({ batchId: 'click-1', paymentsCreated: 0 })
      expect(payments.length).toBeLessThan(40)
    })

    it('refuses a batch with 409 once MAX_OPEN_CASES cases are new or processing', async () => {
      const { api, settle } = await start()

      for (const batchId of ['a', 'b', 'c']) await api.post('/api/demo/batch').set('cookie', COOKIE).send({ batchId })
      await settle()
      const refused = await api.post('/api/demo/batch').set('cookie', COOKIE).send({ batchId: 'd' })

      expect(3 * NEW_CASES_PER_BATCH).toBeGreaterThanOrEqual(MAX_OPEN_CASES)
      expect({ status: refused.status, message: refused.body.error.message }).toStrictEqual({
        status: 409,
        message: expect.stringContaining(`limit ${MAX_OPEN_CASES}`),
      })
    })
  })
})
