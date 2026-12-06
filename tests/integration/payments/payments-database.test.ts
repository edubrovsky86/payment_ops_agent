import { setTimeout as sleep } from 'node:timers/promises'

import { afterAll, describe, expect, it, vi } from 'vitest'

import { createLogger } from '../../../src/logger/logger'
import { LedgerRepository } from '../../../src/ledger/ledger-repository/ledger.repository'
import { LedgerReason } from '../../../contract/ledger/ledger-enums.consts'
import { PaymentPoster } from '../../../src/payments/postings/payment-postings'
import { PaymentRecoveryService, STUCK_CREATED_AFTER_MS } from '../../../src/payments/recovery/payment-recovery.service'
import { PaymentRepository } from '../../../src/payments/store/payment.repository'
import { PaymentService } from '../../../src/payments/creation/payment.service'
import { RailEventService } from '../../../src/payments/rail-events/rail-event.service'
import { InsufficientFundsError } from '../../../src/payments/payment.errors'
import { SepaReasonCode } from '../../../contract/rails/reason-codes'
import { RefusalReason } from '../../../src/rails/rail.types'
import { parseScenario } from '../../../src/rails/sepa-sim/sepa-scenario/sepa-scenario'
import { SepaSimRail } from '../../../src/rails/sepa-sim/sepa-sim-rail'
import { describePaymentStoreContract } from '../../../src/testing/mocks/contracts/payment-store-contract'
import { MockCaseOpener } from '../../../src/testing/mocks/mock-case-opener'
import { MockClock } from '../../../src/testing/mocks/mock-clock'
import { MockRail } from '../../../src/testing/mocks/mock-rail'
import { PaymentStatus } from '../../../contract/payments/payment.types'
import { RailName } from '../../../contract/rails/rail-types'
import { accountIdSchema, paymentIdSchema, railEventIdSchema } from '../../../contract/ids/entity-ids.types'
import { Currency } from '../../../contract/money/currency'
import { toMinorUnits } from '../../../contract/money/minor-units'
import { TestDatabases } from '../ledger/test-database'

import type { Database } from '../../../src/db/database'
import type { CreatePaymentRequest } from '../../../src/payments/payment-record.types'
import type { RailEvent } from '../../../src/rails/rail-event.types'

const databaseUrl = process.env['DATABASE_URL'] ?? 'postgres://app:app@localhost:5432/app'

interface Setup {
  readonly db: Database
  readonly ledger: LedgerRepository
  readonly clock: MockClock
  readonly sepa: SepaSimRail
  readonly stablecoin: MockRail
  readonly service: PaymentService
  readonly handler: RailEventService
  readonly recovery: PaymentRecoveryService
  readonly caseOpener: MockCaseOpener
  readonly events: RailEvent[]
}

const CUSTOMER = accountIdSchema.parse('acme_gmbh_eur')
const CUSTOMER_USDC = accountIdSchema.parse('acme_gmbh_usdc')
const FUNDING = accountIdSchema.parse('cobalt_bv_eur')
const FUNDING_USDC = accountIdSchema.parse('delta_labs_usdc')
const FUNDED = 100_000n
const AMOUNT = 10_000n
/** More than the pool's 10 connections. */
const PARALLEL_PAYMENTS = 30
const RETRY_WAIT_MS = 20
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

describePaymentStoreContract('PaymentRepository', async () => {
  const { db } = await databases.create()
  const ledger = new LedgerRepository(db)

  await fund(ledger, FUNDING, CUSTOMER, Currency.Eur)

  return { store: new PaymentRepository(db, ledger), accountId: CUSTOMER, balance: toMinorUnits(FUNDED) }
})

async function setup(): Promise<Setup> {
  const { db } = await databases.create()
  const ledger = new LedgerRepository(db)
  const clock = new MockClock(new Date())
  const sepa = new SepaSimRail({ clock, scenario })
  const stablecoin = new MockRail({ name: RailName.Stablecoin, clock })
  const store = new PaymentRepository(db, ledger)
  const poster = new PaymentPoster(ledger)
  const caseOpener = new MockCaseOpener()
  const rails = [sepa, stablecoin]
  const service = new PaymentService({ store, poster, accounts: ledger, rails, clock, logger: createLogger('silent') })
  const logger = createLogger('silent')
  const handler = new RailEventService({ store, poster, caseOpener, rails, logger, delay: () => Promise.resolve() })
  const recovery = new PaymentRecoveryService({
    store,
    submitter: service,
    replayer: handler,
    caseOpener,
    clock,
    logger,
  })

  await fund(ledger, FUNDING, CUSTOMER, Currency.Eur)
  await fund(ledger, FUNDING_USDC, CUSTOMER_USDC, Currency.Usdc)
  const events: RailEvent[] = []

  for (const rail of rails) rail.subscribe((event) => events.push(event))

  return { db, ledger, clock, sepa, stablecoin, service, handler, recovery, caseOpener, events }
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

  describe('creating a payment to a listed name', () => {
    it('rejects it in the database before the hold: no posting, no rail call, and replays get the same answer', async () => {
      const env = await setup()
      const submit = vi.spyOn(env.sepa, 'submit')
      const listed: CreatePaymentRequest = {
        ...request('k1', CLOSED_ACCOUNT),
        creditor: { name: 'Northern Star Trading Co', account: CLOSED_ACCOUNT },
      }

      const results = await Promise.all(Array.from({ length: 3 }, () => env.service.createPaymentOutcome(listed)))
      const payment = results[0]?.payment
      await deliverAndHandle(env)

      const payments = await env.db.selectFrom('payments').select(['id', 'status']).execute()
      const events = await env.db.selectFrom('payment_events').select(['id', 'type']).execute()
      const postings = await env.db
        .selectFrom('ledger_transactions')
        .select('id')
        .where('payment_id', 'is not', null)
        .execute()

      expect({
        answers: results.map((result) => result.payment),
        stored: results.filter((result) => result.created).length,
      }).toStrictEqual({ answers: [payment, payment, payment], stored: 1 })

      expect({ payments, events, postings, calls: submit.mock.calls.length }).toStrictEqual({
        payments: [{ id: payment?.id, status: PaymentStatus.Rejected }],
        events: [{ id: `${payment?.id}:screened`, type: 'rejected' }],
        postings: [],
        calls: 0,
      })

      expect(await balance(env.ledger, 'acme_gmbh_eur')).toBe(FUNDED)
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

describe('payments under load and failure', () => {
  it('completes more parallel payments than the pool has connections', async () => {
    const env = await setup()
    const keys = Array.from({ length: PARALLEL_PAYMENTS }, (_unused, index) => `load-${index}`)
    const payments = await Promise.all(keys.map((key) => env.service.createPayment(request(key, OK_ACCOUNT, 1_000n))))

    expect(payments.map((payment) => payment.status)).toStrictEqual(keys.map(() => PaymentStatus.Submitted))
    expect(await balance(env.ledger, 'holds_sepa')).toBe(BigInt(PARALLEL_PAYMENTS) * 1_000n)
  })

  it('applies a settlement that arrives before the payment is marked submitted', async () => {
    const env = await setup()
    let signalFailed: () => void = () => undefined

    const failedOnce = new Promise<void>((resolve) => {
      signalFailed = resolve
    })

    const handler = new RailEventService({
      store: new PaymentRepository(env.db, env.ledger),
      poster: new PaymentPoster(env.ledger),
      caseOpener: env.caseOpener,
      rails: [env.sepa],
      logger: createLogger('silent'),
      delay: async () => {
        signalFailed()
        await sleep(RETRY_WAIT_MS)
      },
    })

    handler.start()
    const submit = env.sepa.submit.bind(env.sepa)

    env.sepa.submit = async (instruction): ReturnType<typeof submit> => {
      const result = await submit(instruction)

      env.clock.advance(ADVANCE_PAST_ALL_MS)
      await env.sepa.deliverDue()
      await failedOnce

      return result
    }

    const payment = await env.service.createPayment(request('k1'))

    await handler.drain()

    expect(await statusOf(env.db, payment.id)).toBe(PaymentStatus.Settled)
    expect(await balance(env.ledger, 'rail_settlement_sepa')).toBe(AMOUNT)
  })

  it('leaves a payment in created when the rail throws, and recovery sends it', async () => {
    const env = await setup()
    const submit = env.sepa.submit.bind(env.sepa)
    let calls = 0

    env.sepa.submit = (instruction): ReturnType<typeof submit> => {
      calls += 1
      return calls === 1 ? Promise.reject(new Error('rail down')) : submit(instruction)
    }

    const payment = await env.service.createPayment(request('k1'))

    expect(payment.status).toBe(PaymentStatus.Created)
    expect(await balance(env.ledger, 'holds_sepa')).toBe(AMOUNT)

    env.clock.advance(STUCK_CREATED_AFTER_MS * 2)

    expect(await env.recovery.recoverStuckPayments()).toMatchObject({ resubmitted: 1, casesConfirmed: 0 })
    expect(await statusOf(env.db, payment.id)).toBe(PaymentStatus.Submitted)
  })

  it('recovers a case the opener failed to open', async () => {
    const env = await setup()
    const open = env.caseOpener.openCase.bind(env.caseOpener)
    let failing = true

    env.caseOpener.openCase = (paymentId): ReturnType<typeof open> =>
      failing ? Promise.reject(new Error('case store down')) : open(paymentId)

    const payment = await env.service.createPayment(request('k1', CLOSED_ACCOUNT))

    env.clock.advance(ADVANCE_PAST_ALL_MS)
    await env.sepa.deliverDue()
    for (const event of env.events.splice(0)) await env.handler.handle(event).catch(() => undefined)

    expect(await statusOf(env.db, payment.id)).toBe(PaymentStatus.Failed)

    failing = false

    expect(await env.recovery.recoverStuckPayments()).toMatchObject({ resubmitted: 0, casesConfirmed: 1 })
    expect(await env.caseOpener.openCase(payment.id)).toMatchObject({ created: false })
    expect(await env.recovery.recoverStuckPayments()).toMatchObject({ casesConfirmed: 0 })
  })

  it('replays an event the handler gave up on, and moves the money exactly once', async () => {
    const env = await setup()

    env.handler.start()
    const submit = env.sepa.submit.bind(env.sepa)
    let first = true

    env.sepa.submit = async (instruction): ReturnType<typeof submit> => {
      const result = await submit(instruction)

      if (!first) return result
      first = false
      env.clock.advance(ADVANCE_PAST_ALL_MS)
      await env.sepa.deliverDue()
      await env.handler.drain()

      throw new Error('rail did not answer in time')
    }

    const payment = await env.service.createPayment(request('k1'))

    expect(payment.status).toBe(PaymentStatus.Created)

    const pending = await env.db.selectFrom('rail_event_inbox').select('id').where('applied_at', 'is', null).execute()

    expect(pending).toStrictEqual([{ id: `${payment.id}:settled` }])

    env.clock.advance(ADVANCE_PAST_ALL_MS)

    expect(await env.recovery.recoverStuckPayments()).toMatchObject({ resubmitted: 1, eventsReplayed: 1 })
    expect(await statusOf(env.db, payment.id)).toBe(PaymentStatus.Settled)

    await env.recovery.recoverStuckPayments()

    expect(await balance(env.ledger, 'rail_settlement_sepa')).toBe(AMOUNT)
    expect(await balance(env.ledger, 'holds_sepa')).toBe(0n)
  })

  it('does not post twice when two handlers apply the same new event at once', async () => {
    const env = await setup()
    const payment = await env.service.createPayment(request('k1', CLOSED_ACCOUNT))

    env.clock.advance(ADVANCE_PAST_ALL_MS)
    await env.sepa.deliverDue()
    const delivered = env.events.splice(0)

    await Promise.all(delivered.flatMap((event) => [env.handler.handle(event), env.handler.handle(event)]))

    expect(await statusOf(env.db, payment.id)).toBe(PaymentStatus.Failed)
    expect(await balance(env.ledger, 'suspense_sepa')).toBe(AMOUNT)
    expect(await ledgerSum(env.db)).toBe(0n)
  })

  it('discards a malformed inbox row and still runs the rest of recovery', async () => {
    const env = await setup()

    await env.db
      .insertInto('rail_event_inbox')
      .values({ id: 'bad-1', payment_id: 'p', payload: { type: 'railSettled' } })
      .execute()

    const payment = await env.service.createPayment(request('k1', CLOSED_ACCOUNT))

    env.clock.advance(ADVANCE_PAST_ALL_MS)
    await env.sepa.deliverDue()
    for (const event of env.events.splice(0)) await env.handler.handle(event)
    env.caseOpener.openCase = (): ReturnType<typeof env.caseOpener.openCase> => Promise.reject(new Error('down'))
    await env.recovery.recoverStuckPayments()

    const row = await env.db
      .selectFrom('rail_event_inbox')
      .select('discard_reason')
      .where('id', '=', 'bad-1')
      .executeTakeFirst()

    expect(row?.discard_reason).toBe('malformed')
    expect(await statusOf(env.db, payment.id)).toBe(PaymentStatus.Failed)
  })

  it('counts concurrent failed replays of an event without losing one', async () => {
    const env = await setup()
    const payment = await env.service.createPayment(request('k1'))
    const eventId = `${payment.id}:accepted`

    await env.handler.handle({
      type: 'railAccepted',
      id: railEventIdSchema.parse(eventId),
      paymentId: payment.id,
      occurredAt: new Date(0),
    })

    const store = new PaymentRepository(env.db, env.ledger)
    const counts = await Promise.all([1, 2, 3].map(() => store.recordReplayFailure(eventId, 'boom')))

    expect(counts.sort()).toStrictEqual([1, 2, 3])
  })

  it('discards an event for a payment that does not exist', async () => {
    const env = await setup()

    await env.handler.handle({
      type: 'railSettled',
      id: railEventIdSchema.parse('ghost:settled'),
      paymentId: paymentIdSchema.parse('ghost'),
      occurredAt: new Date(0),
    })

    const row = await env.db.selectFrom('rail_event_inbox').select(['discard_reason']).executeTakeFirstOrThrow()

    expect(row.discard_reason).toMatch(/Payment not found/)
  })

  it('rejects a zero amount in the database when the application check is bypassed', async () => {
    const env = await setup()
    const store = new PaymentRepository(env.db, env.ledger)
    const zero = { ...request('k1'), amount: toMinorUnits(0n) }

    await expect(store.transaction((tx) => tx.insertPayment(zero))).rejects.toThrow(/payments_amount_check/)
  })

  it('stores the debtor and creditor in their own columns and reads them back unchanged', async () => {
    const env = await setup()
    const store = new PaymentRepository(env.db, env.ledger)
    const debtor = { name: 'Acme GmbH', account: '0xdef', network: 'ethereum' }
    const creditor = { name: 'Hans Becker', account: '0xabc', network: 'base' }
    const stored = await store.transaction((tx) => tx.insertPayment({ ...request('k1'), debtor, creditor }))

    expect(stored?.debtor).toStrictEqual(debtor)
    expect(stored?.creditor).toStrictEqual(creditor)
  })

  it('rejects an empty party name or a malformed network in the database', async () => {
    const env = await setup()
    const store = new PaymentRepository(env.db, env.ledger)
    const base = request('k1')

    await expect(
      store.transaction((tx) => tx.insertPayment({ ...base, creditor: { ...base.creditor, name: '' } })),
    ).rejects.toThrow(/payments_parties_not_empty/)
    await expect(
      store.transaction((tx) => tx.insertPayment({ ...base, creditor: { ...base.creditor, network: 'Base Main' } })),
    ).rejects.toThrow(/payments_creditor_network_format/)
  })

  it('rejects a payment whose currency does not fit its rail or its debited account', async () => {
    const env = await setup()
    const store = new PaymentRepository(env.db, env.ledger)
    const base = request('k1')

    await expect(store.transaction((tx) => tx.insertPayment({ ...base, rail: RailName.Stablecoin }))).rejects.toThrow(
      /payments_rail_currency/,
    )
    await expect(
      store.transaction((tx) => tx.insertPayment({ ...base, debitAccountId: CUSTOMER_USDC })),
    ).rejects.toThrow(/debits an account in USDC/)
    await expect(
      store.transaction((tx) => tx.insertPayment({ ...base, debitAccountId: accountIdSchema.parse('suspense_sepa') })),
    ).rejects.toThrow(/must debit a customer account/)

    const stored = await store.transaction((tx) => tx.insertPayment(base))

    await expect(
      env.db
        .updateTable('payments')
        .set({ debit_account_id: CUSTOMER_USDC })
        .where('id', '=', stored?.id ?? '')
        .execute(),
    ).rejects.toThrow(/debits an account in USDC/)
  })

  it('rejects an inbox event discarded without a reason', async () => {
    const env = await setup()

    await expect(
      env.db
        .insertInto('rail_event_inbox')
        .values({ id: 'evt-1', payment_id: 'pay-1', payload: {}, discarded_at: new Date(0) })
        .execute(),
    ).rejects.toThrow(/rail_event_inbox_discard_has_reason/)
    await expect(
      env.db
        .insertInto('rail_event_inbox')
        .values({ id: 'evt-2', payment_id: 'pay-1', payload: {}, discard_reason: 'Payment not found' })
        .execute(),
    ).rejects.toThrow(/rail_event_inbox_discard_has_reason/)
  })

  it('rejects a ledger transaction that names a payment that does not exist', async () => {
    const env = await setup()

    await expect(
      env.ledger.post({
        entries: [
          { accountId: FUNDING, amount: toMinorUnits(-1n), currency: Currency.Eur },
          { accountId: CUSTOMER, amount: toMinorUnits(1n), currency: Currency.Eur },
        ],
        idempotencyKey: 'orphan',
        reason: LedgerReason.PaymentRelease,
        reference: { paymentId: paymentIdSchema.parse('no-such-payment') },
      }),
    ).rejects.toThrow(/ledger_transactions_payment_id_fkey/)
  })
})
