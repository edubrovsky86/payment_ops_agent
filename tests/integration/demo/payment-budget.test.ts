import request from 'supertest'
import { afterAll, afterEach, describe, expect, it } from 'vitest'

import { seedFunding } from '../../../db/seed/seed-funding'
import { SESSION_COOKIE_NAME, signSession } from '../../../src/auth/session-cookie'
import { createLogger } from '../../../src/logger/logger'
import { createApp } from '../../../src/server/create-app'
import { createServerWiring } from '../../../src/server/server-wiring'
import { MAX_OPEN_CASES } from '../../../src/payments/creation/open-case-budget'
import { MockClock } from '../../../src/testing/mocks/mock-clock'
import { Role } from '../../../contract/auth/session.types'
import { TestDatabases } from '../ledger/test-database'

import type { RequestHandler } from 'express'
import type { ServerWiring } from '../../../src/server/server-wiring'

const databaseUrl = process.env['DATABASE_URL'] ?? 'postgres://app:app@localhost:5432/app'
const databases = new TestDatabases(databaseUrl)
const SESSION_SECRET = 'payment-budget-test-secret-of-at-least-32-chars'
const COOKIE = `${SESSION_COOKIE_NAME}=${signSession({ role: Role.Ops, displayName: 'Ana' }, SESSION_SECRET)}`
const PAYMENTS_TRIED = 60

const wirings: ServerWiring[] = []
afterEach(async () => {
  for (const wiring of wirings.splice(0)) await wiring.stop()
})
afterAll(() => databases.dropAll())

function paymentBody(key: string): Record<string, unknown> {
  return {
    idempotencyKey: key,
    rail: 'sepa',
    debitAccountId: 'acme_gmbh_eur',
    amount: '10000',
    currency: 'EUR',
    debtor: { name: 'Acme GmbH', account: 'DE89370400440532013000' },
    creditor: { name: 'Bob Smith', account: 'DE00000000000000000002' },
    remittanceText: 'Invoice',
  }
}

async function start(): Promise<ReturnType<typeof request>> {
  const { db } = await databases.create()

  await seedFunding(db)

  const wiring = await createServerWiring({
    db,
    logger: createLogger('silent'),
    clock: new MockClock(new Date()),
    auth: { sessionSecret: SESSION_SECRET, secureCookie: false },
  })

  wirings.push(wiring)

  const nextHandler: RequestHandler = (_req, res) => {
    res.send('next page')
  }

  return request(createApp(wiring.services, nextHandler))
}

describe('POST /api/payments with the open case budget', () => {
  it('refuses single payments once MAX_OPEN_CASES payments wait for their rail', async () => {
    const api = await start()
    const statuses: number[] = []

    for (let i = 0; i < PAYMENTS_TRIED; i += 1) {
      const res = await api
        .post('/api/payments')
        .set('cookie', COOKIE)
        .send(paymentBody(`pay-${i}`))

      statuses.push(res.status)
    }

    expect({
      created: statuses.filter((status) => status === 201).length,
      refused: statuses.filter((status) => status === 409).length,
    }).toStrictEqual({ created: MAX_OPEN_CASES, refused: PAYMENTS_TRIED - MAX_OPEN_CASES })
  })

  it('creates exactly MAX_OPEN_CASES of many payments sent at the same moment', async () => {
    const api = await start()

    const responses = await Promise.all(
      Array.from({ length: PAYMENTS_TRIED }, (_, i) =>
        api
          .post('/api/payments')
          .set('cookie', COOKIE)
          .send(paymentBody(`pay-${i}`)),
      ),
    )

    expect({
      created: responses.filter((res) => res.status === 201).length,
      refused: responses.filter((res) => res.status === 409).length,
    }).toStrictEqual({ created: MAX_OPEN_CASES, refused: PAYMENTS_TRIED - MAX_OPEN_CASES })
  })

  it('answers a replay of an existing payment with 200 while the budget is used up', async () => {
    const api = await start()

    for (let i = 0; i < MAX_OPEN_CASES; i += 1) {
      await api
        .post('/api/payments')
        .set('cookie', COOKIE)
        .send(paymentBody(`pay-${i}`))
    }

    const replay = await api.post('/api/payments').set('cookie', COOKIE).send(paymentBody('pay-0'))
    const fresh = await api.post('/api/payments').set('cookie', COOKIE).send(paymentBody('pay-new'))

    expect({ replay: replay.status, fresh: fresh.status }).toStrictEqual({ replay: 200, fresh: 409 })
  })
})
