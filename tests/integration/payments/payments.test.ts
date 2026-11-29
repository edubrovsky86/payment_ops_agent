import { afterAll, describe, expect, it, vi } from 'vitest'

import { createLogger } from '../../../src/logger'
import { LedgerRepository } from '../../../src/ledger/ledger-repository'
import { LedgerReason } from '../../../src/ledger/types'
import { PaymentPoster } from '../../../src/payments/payment-poster'
import { PaymentRepository } from '../../../src/payments/payment-repository'
import { PaymentService } from '../../../src/payments/payment-service'
import { RailEventHandler } from '../../../src/payments/rail-event-handler'
import { InsufficientFundsError } from '../../../src/payments/errors'
import { SepaReasonCode } from '../../../src/rails/reason-codes'
import { RefusalReason } from '../../../src/rails/types'
import { parseScenario } from '../../../src/rails/sepa-sim/scenario'
import { SepaSimRail } from '../../../src/rails/sepa-sim/sepa-sim-rail'
import { MockCaseOpener } from '../../../src/testing/mocks/mock-case-opener'
import { MockClock } from '../../../src/testing/mocks/mock-clock'
import { MockRail } from '../../../src/testing/mocks/mock-rail'
import { PaymentStatus, RailName } from '../../../src/types/constants'
import { accountIdSchema, railEventIdSchema } from '../../../src/types/ids'
import { Currency, toMinorUnits } from '../../../src/types/money'
import { TestDatabases } from '../ledger/test-database'

import type { Database } from '../../../src/db'
import type { CreatePaymentRequest } from '../../../src/payments/types'
import type { RailEvent } from '../../../src/rails/types'

const databaseUrl = process.env['DATABASE_URL'] ?? 'postgres://app:app@localhost:5432/app'
const CUSTOMER = accountIdSchema.parse('acme_gmbh_eur')
const CUSTOMER_USDC = accountIdSchema.parse('acme_gmbh_usdc')
const FUNDING = accountIdSchema.parse('cobalt_bv_eur')
const FUNDING_USDC = accountIdSchema.parse('delta_labs_usdc')
const FUNDED = 100_000n
const AMOUNT = 10_000n
const ADVANCE_PAST_ALL_MS = 1_000_000
const CLOSED_ACCOUNT = 'DE-CLOSED'
const RETURN_ACCOUNT = 'DE-RETURN'
const REFUSE_ACCOUNT = 'DE-REFUSE'
const OK_ACCOUNT = 'DE-OK'

const scenario = parseScenario({
  name: 'payments-integration',
  default: { type: 'settle' },
  rules: [
    {
      match: { creditorAccount: CLOSED_ACCOUNT },
      outcome: { type: 'reject', reasonCode: SepaReasonCode.ClosedAccount },
    },
    {
      match: { creditorAccount: RETURN_ACCOUNT },
      outcome: { type: 'settleThenReturn', reasonCode: SepaReasonCode.ClosedAccount },
    },
    { match: { creditorAccount: REFUSE_ACCOUNT }, outcome: { type: 'refuse', reason: RefusalReason.CutoffMissed } },
  ],
})

const databases = new TestDatabases(databaseUrl)
afterAll(() => databases.dropAll())

async function setup(): Promise<Setup> {
  const { db } = await databases.create()
  const ledger = new LedgerRepository(db)
  const clock = new MockClock()
  const sepa = new SepaSimRail({ clock, scenario })
  const stablecoin = new MockRail({ name: RailName.Stablecoin, clock })
  const store = new PaymentRepository(db, ledger)
  const poster = new PaymentPoster(ledger)
  const caseOpener = new MockCaseOpener()
  const rails = [sepa, stablecoin]
  const service = new PaymentService({ store, poster, accounts: ledger, rails, clock })
  const handler = new RailEventHandler({ store, poster, caseOpener, rails, logger: createLogger('silent') })
  await fund(ledger, FUNDING, CUSTOMER, Currency.Eur)
  await fund(ledger, FUNDING_USDC, CUSTOMER_USDC, Currency.Usdc)
  const events: RailEvent[] = []
  for (const rail of rails) rail.subscribe((event) => events.push(event))
  return { db, ledger, clock, sepa, stablecoin, service, handler, caseOpener, events }
}

async function fund(
  ledger: LedgerRepository,
  from: typeof FUNDING,
  to: typeof CUSTOMER,
  currency: Currency,
): Promise<void> {
  await ledger.post({
    entries: [
      { accountId: from, amount: toMinorUnits(-FUNDED), currency },
      { accountId: to, amount: toMinorUnits(FUNDED), currency },
    ],
    idempotencyKey: `fund:${to}`,
    reason: LedgerReason.PaymentRelease,
  })
}

function request(idempotencyKey: string, creditorAccount = OK_ACCOUNT, amount = AMOUNT): CreatePaymentRequest {
  return {
    idempotencyKey,
    rail: RailName.Sepa,
    debitAccountId: CUSTOMER,
    amount: toMinorUnits(amount),
    currency: Currency.Eur,
    debtor: { name: 'Acme GmbH', account: 'DE00000000000000000099' },
    creditor: { name: 'Bob', account: creditorAccount },
    remittanceText: 'Invoice 1',
  }
}

async function balance(ledger: LedgerRepository, name: string): Promise<bigint> {
  return (await ledger.getBalance(accountIdSchema.parse(name))).amount
}

/** Delivers every due rail event and applies the ones collected, in order. */
async function deliverAndHandle(env: Setup): Promise<void> {
  env.clock.advance(ADVANCE_PAST_ALL_MS)
  await env.sepa.deliverDue()
  await env.stablecoin.flush()
  for (const event of env.events.splice(0)) await env.handler.handle(event)
}

async function ledgerSum(db: Database): Promise<bigint> {
  const row = await db
    .selectFrom('ledger_entries')
    .select((eb) => eb.fn.sum<bigint>('amount').as('total'))
    .executeTakeFirstOrThrow()
  return BigInt(row.total ?? 0n)
}

async function statusOf(db: Database, paymentId: string): Promise<string> {
  const row = await db.selectFrom('payments').select('status').where('id', '=', paymentId).executeTakeFirstOrThrow()
  return row.status
}

interface Setup {
  readonly db: Database
  readonly ledger: LedgerRepository
  readonly clock: MockClock
  readonly sepa: SepaSimRail
  readonly stablecoin: MockRail
  readonly service: PaymentService
  readonly handler: RailEventHandler
  readonly caseOpener: MockCaseOpener
  readonly events: RailEvent[]
}

describe('payments', () => {
  describe('creating a payment', () => {
    it('holds the amount and submits it to the rail', async () => {
      const env = await setup()
      const payment = await env.service.createPayment(request('k1'))
      expect(payment.status).toBe(PaymentStatus.Submitted)
      expect(await balance(env.ledger, 'acme_gmbh_eur')).toBe(FUNDED - AMOUNT)
      expect(await balance(env.ledger, 'holds_sepa')).toBe(AMOUNT)
    })

    it('posts once when the same idempotency key arrives in parallel', async () => {
      const env = await setup()
      const payments = await Promise.all(Array.from({ length: 5 }, () => env.service.createPayment(request('k1'))))
      expect(new Set(payments.map((payment) => payment.id)).size).toBe(1)
      expect(await balance(env.ledger, 'holds_sepa')).toBe(AMOUNT)
      const rows = await env.db.selectFrom('payments').select('id').execute()
      expect(rows).toHaveLength(1)
    })

    it('lets only one of two parallel payments spend the same money', async () => {
      const env = await setup()
      const results = await Promise.allSettled([
        env.service.createPayment(request('k1', OK_ACCOUNT, 60_000n)),
        env.service.createPayment(request('k2', OK_ACCOUNT, 60_000n)),
      ])
      expect(results.map((result) => result.status).sort()).toStrictEqual(['fulfilled', 'rejected'])
      const rejected = results.find((result) => result.status === 'rejected')
      expect(rejected?.status === 'rejected' && rejected.reason).toBeInstanceOf(InsufficientFundsError)
      expect(await balance(env.ledger, 'holds_sepa')).toBe(60_000n)
    })

    it('releases the hold when the rail refuses the payment', async () => {
      const env = await setup()
      const payment = await env.service.createPayment(request('k1', REFUSE_ACCOUNT))
      expect(payment.status).toBe(PaymentStatus.Rejected)
      expect(await statusOf(env.db, payment.id)).toBe(PaymentStatus.Rejected)
      expect(await balance(env.ledger, 'acme_gmbh_eur')).toBe(FUNDED)
      expect(await balance(env.ledger, 'holds_sepa')).toBe(0n)
    })
  })

  describe('rail events', () => {
    it('settles a payment from holds to rail settlement', async () => {
      const env = await setup()
      const payment = await env.service.createPayment(request('k1'))
      await deliverAndHandle(env)
      expect(await statusOf(env.db, payment.id)).toBe(PaymentStatus.Settled)
      expect(await balance(env.ledger, 'holds_sepa')).toBe(0n)
      expect(await balance(env.ledger, 'rail_settlement_sepa')).toBe(AMOUNT)
      expect(await balance(env.ledger, 'suspense_sepa')).toBe(0n)
    })

    it('moves a failed payment to suspense and opens one case', async () => {
      const env = await setup()
      const payment = await env.service.createPayment(request('k1', CLOSED_ACCOUNT))
      await deliverAndHandle(env)
      expect(await statusOf(env.db, payment.id)).toBe(PaymentStatus.Failed)
      expect(await balance(env.ledger, 'holds_sepa')).toBe(0n)
      expect(await balance(env.ledger, 'suspense_sepa')).toBe(AMOUNT)
      expect(await balance(env.ledger, 'acme_gmbh_eur')).toBe(FUNDED - AMOUNT)
      const events = await env.db.selectFrom('payment_events').select(['type', 'reason_code']).orderBy('seq').execute()
      expect(events).toStrictEqual([
        { type: 'created', reason_code: null },
        { type: 'submitted', reason_code: null },
        { type: 'accepted', reason_code: null },
        { type: 'failed', reason_code: SepaReasonCode.ClosedAccount },
      ])
    })

    it('moves a returned payment from rail settlement to suspense', async () => {
      const env = await setup()
      const payment = await env.service.createPayment(request('k1', RETURN_ACCOUNT))
      await deliverAndHandle(env)
      expect(await statusOf(env.db, payment.id)).toBe(PaymentStatus.Returned)
      expect(await balance(env.ledger, 'rail_settlement_sepa')).toBe(0n)
      expect(await balance(env.ledger, 'suspense_sepa')).toBe(AMOUNT)
    })

    it('does not post twice or open a second case when events are replayed', async () => {
      const env = await setup()
      const payment = await env.service.createPayment(request('k1', CLOSED_ACCOUNT))
      env.clock.advance(ADVANCE_PAST_ALL_MS)
      await env.sepa.deliverDue()
      const delivered = env.events.splice(0)
      for (const event of [...delivered, ...delivered]) await env.handler.handle(event)
      await Promise.all(delivered.map((event) => env.handler.handle(event)))
      expect(await balance(env.ledger, 'suspense_sepa')).toBe(AMOUNT)
      const events = await env.db
        .selectFrom('payment_events')
        .select('id')
        .where('payment_id', '=', payment.id)
        .execute()
      expect(events).toHaveLength(delivered.length + 2)
      const reopened = await env.caseOpener.openCase(payment.id)
      expect(reopened.created).toBe(false)
    })

    it('rolls back the event when the lifecycle refuses it', async () => {
      const env = await setup()
      const payment = await env.service.createPayment(request('k1'))
      await expect(
        env.handler.handle({
          type: 'railReturned',
          id: railEventIdSchema.parse('early-return'),
          paymentId: payment.id,
          reasonCode: SepaReasonCode.ClosedAccount,
          occurredAt: new Date(0),
        }),
      ).rejects.toThrow()
      const recorded = await env.db.selectFrom('payment_events').select('id').where('id', '=', 'early-return').execute()
      expect(recorded).toStrictEqual([])
      expect(await balance(env.ledger, 'suspense_sepa')).toBe(0n)
    })

    it('applies events from a subscribed rail', async () => {
      const env = await setup()
      const stop = env.handler.start()
      const payment = await env.service.createPayment(request('k1', CLOSED_ACCOUNT))
      env.clock.advance(ADVANCE_PAST_ALL_MS)
      await env.sepa.deliverDue()
      await vi.waitFor(async () => expect(await statusOf(env.db, payment.id)).toBe(PaymentStatus.Failed))
      stop()
    })

    it('uses the stablecoin accounts for a USDC payment', async () => {
      const env = await setup()
      const payment = await env.service.createPayment({
        ...request('k1'),
        rail: RailName.Stablecoin,
        debitAccountId: CUSTOMER_USDC,
        currency: Currency.Usdc,
      })
      await deliverAndHandle(env)
      expect(await statusOf(env.db, payment.id)).toBe(PaymentStatus.Settled)
      expect(await balance(env.ledger, 'rail_settlement_stable')).toBe(AMOUNT)
    })
  })

  describe('the ledger overall', () => {
    it('keeps every entry summing to zero across all outcomes', async () => {
      const env = await setup()
      for (const [index, account] of [OK_ACCOUNT, CLOSED_ACCOUNT, RETURN_ACCOUNT, REFUSE_ACCOUNT].entries()) {
        await env.service.createPayment(request(`k${index}`, account))
      }
      await deliverAndHandle(env)
      expect(await ledgerSum(env.db)).toBe(0n)
    })
  })
})
