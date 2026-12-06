import { randomUUID } from 'node:crypto'

import request from 'supertest'

import { AgentLoop } from '../../../src/agent/agent-loop/agent-loop'
import { CaseAgent } from '../../../src/agent/case-agent'
import { signSession, SESSION_COOKIE_NAME } from '../../../src/auth/session-cookie'
import { CaseProcessor } from '../../../src/case-processor/case-processor'
import { PostgresCaseQueue } from '../../../src/case-processor/case-queue'
import { CASE_LEASE_MS } from '../../../src/cases/case-store.types'
import { CaseRepository } from '../../../src/cases/case.repository'
import { CaseRoutingService } from '../../../src/case-processor/case-routing.service'
import { GatewayService } from '../../../src/gateway/proposals/gateway.service'
import { LedgerRepository } from '../../../src/ledger/ledger-repository/ledger.repository'
import { createLogger } from '../../../src/logger/logger'
import { ResendPaymentRepository } from '../../../src/payments/store/resend-payment.repository'
import { SepaReasonCode } from '../../../contract/rails/reason-codes'
import { parseScenario } from '../../../src/rails/sepa-sim/sepa-scenario/sepa-scenario'
import { parseStablecoinScenario } from '../../../src/rails/stablecoin-sim/stablecoin-scenario'
import { createApp } from '../../../src/server/create-app'
import { createServerWiring } from '../../../src/server/server-wiring'
import { MockChainReader } from '../../../src/testing/mocks/mock-chain-reader'
import { MockClock } from '../../../src/testing/mocks/mock-clock'
import { MockLlmCallLog } from '../../../src/testing/mocks/mock-llm-call-log'
import { MockLlmClient } from '../../../src/testing/mocks/mock-llm-client'
import { Currency } from '../../../contract/money/currency'
import { LedgerReason } from '../../../contract/ledger/ledger-enums.consts'
import { accountIdSchema } from '../../../contract/ids/entity-ids.types'
import { toMinorUnits } from '../../../contract/money/minor-units'
import { RailName } from '../../../contract/rails/rail-types'
import { Role } from '../../../contract/auth/session.types'
import { TestDatabases } from '../ledger/test-database'

import type { RequestHandler } from 'express'
import type { LlmResponse } from '../../../src/agent/llm/llm-client.types'
import type { Database } from '../../../src/db/database'
import type { ServerWiring } from '../../../src/server/server-wiring'
import type { Session } from '../../../contract/auth/session.types'

export const databaseUrl = process.env['DATABASE_URL'] ?? 'postgres://app:app@localhost:5432/app'
export const databases = new TestDatabases(databaseUrl)

export const SESSION_SECRET = 'wiring-test-secret-of-at-least-32-chars'
export const CUSTOMER = 'acme_gmbh_eur'

/** The system under test: the web wiring, the real case router with a scripted model, and the HTTP app. */
export interface Harness {
  readonly db: Database
  readonly ledger: LedgerRepository
  readonly clock: MockClock
  readonly wiring: ServerWiring
  readonly llm: MockLlmClient
  readonly gateway: GatewayService
  readonly api: ReturnType<typeof request>
  /** A case processor built on the real router, as `worker`. */
  processorFor(worker: string): CaseProcessor
  /** The real router as `worker`, to call with a claim. */
  routerFor(worker: string): CaseRoutingService
  queueFor(worker: string): PostgresCaseQueue
  stop(): Promise<void>
}

export const CUSTOMER_ACCOUNT_ID = accountIdSchema.parse(CUSTOMER)
export const FUNDED = 100_000_000n
export const CLOSED_ACCOUNT = 'DE00000000000000000004'
export const BAD_IBAN_ACCOUNT = 'DE00000000000000000001'
/** The bank stops payments to this account for a regulatory reason (RR04): a compliance case. */
export const REGULATORY_ACCOUNT = 'DE00000000000000000077'
/** A listed name: screening refuses the payment at creation, so it never reaches the rail. */
export const SANCTIONED_NAME = 'Viktor Andreyevich Morozov'
export const CORRECTED_IBAN = 'DE89370400440532013000'
const DEBTOR_IBAN = 'DE00000000000000000099'
/** Moves the mock clock past every delay of the scenario. */
const PAST_ALL_DELAYS_MS = 1_000_000
const FUNDING_ACCOUNT = accountIdSchema.parse('cobalt_bv_eur')

const sepaScenario = parseScenario({
  name: 'wiring-test',
  default: { type: 'settle' },
  rules: [
    {
      match: { creditorAccount: CLOSED_ACCOUNT },
      outcome: { type: 'reject', reasonCode: SepaReasonCode.ClosedAccount },
    },
    {
      match: { creditorAccount: BAD_IBAN_ACCOUNT },
      outcome: { type: 'reject', reasonCode: SepaReasonCode.IncorrectAccountNumber },
    },
    {
      match: { creditorAccount: REGULATORY_ACCOUNT },
      outcome: { type: 'reject', reasonCode: SepaReasonCode.RegulatoryReason },
    },
  ],
})

export const OPS_ANA: Session = { role: Role.Ops, displayName: 'Ana' }
export const OPS_BEN: Session = { role: Role.Ops, displayName: 'Ben' }
export const COMPLIANCE_DANA: Session = { role: Role.Compliance, displayName: 'Dana' }
export const COMPLIANCE_EVE: Session = { role: Role.Compliance, displayName: 'Eve' }

export function cookieOf(session: Session): string {
  return `${SESSION_COOKIE_NAME}=${signSession(session, SESSION_SECRET)}`
}

async function fund(ledger: LedgerRepository): Promise<void> {
  await ledger.post({
    entries: [
      { accountId: FUNDING_ACCOUNT, amount: toMinorUnits(-FUNDED), currency: Currency.Eur },
      { accountId: CUSTOMER_ACCOUNT_ID, amount: toMinorUnits(FUNDED), currency: Currency.Eur },
    ],
    idempotencyKey: `fund:${CUSTOMER}`,
    reason: LedgerReason.PaymentRelease,
  })
}

async function fundUsdc(ledger: LedgerRepository): Promise<void> {
  await ledger.post({
    entries: [
      { accountId: accountIdSchema.parse('delta_labs_usdc'), amount: toMinorUnits(-FUNDED), currency: Currency.Usdc },
      { accountId: accountIdSchema.parse('acme_gmbh_usdc'), amount: toMinorUnits(FUNDED), currency: Currency.Usdc },
    ],
    idempotencyKey: 'fund:acme_gmbh_usdc',
    reason: LedgerReason.PaymentRelease,
  })
}

export async function createHarness(
  modelResponses: readonly LlmResponse[] = [],
  stablecoinScenario: Parameters<typeof parseStablecoinScenario>[0] = {},
): Promise<Harness> {
  const { db } = await databases.create()
  const ledger = new LedgerRepository(db)
  const clock = new MockClock(new Date())
  const logger = createLogger('silent')

  const wiring = await createServerWiring({
    db,
    logger,
    clock,
    auth: { sessionSecret: SESSION_SECRET, secureCookie: false },
    scenarios: { sepa: sepaScenario, stablecoin: parseStablecoinScenario(stablecoinScenario) },
  })

  wiring.start()
  await fund(ledger)
  await fundUsdc(ledger)
  const llm = new MockLlmClient(modelResponses)

  const nextHandler: RequestHandler = (_req, res) => {
    res.send('next page')
  }

  const gateway = new GatewayService({ db, ledger, accounts: ledger, resendPayments: new ResendPaymentRepository() })
  const agent = new CaseAgent(new AgentLoop(llm, new MockLlmCallLog(), 'mock-model'), new MockChainReader(), logger)

  const queueFor = (worker: string): PostgresCaseQueue =>
    new PostgresCaseQueue(db, { workerId: worker, leaseMs: CASE_LEASE_MS })

  const routerFor = (worker: string): CaseRoutingService =>
    new CaseRoutingService({
      cases: new CaseRepository(db),
      gateway,
      queue: queueFor(worker),
      logger,
      agent,
    })

  return {
    db,
    ledger,
    clock,
    wiring,
    llm,
    gateway,
    api: request(createApp(wiring.services, nextHandler)),
    queueFor,
    routerFor,
    processorFor: (worker) => new CaseProcessor(queueFor(worker), routerFor(worker), logger),
    stop: () => wiring.stop(),
  }
}

/** Creates a stablecoin payment through `POST /api/payments` and returns its id. */
export async function createStablecoinPayment(
  harness: Harness,
  options: { readonly address: string; readonly network: string; readonly amount: bigint },
): Promise<string> {
  const res = await harness.api
    .post('/api/payments')
    .set('cookie', cookieOf(OPS_ANA))
    .send({
      idempotencyKey: randomUUID(),
      rail: RailName.Stablecoin,
      debitAccountId: 'acme_gmbh_usdc',
      amount: options.amount.toString(),
      currency: Currency.Usdc,
      debtor: { name: 'Acme GmbH', account: '0x2222222222222222222222222222222222222222', network: options.network },
      creditor: { name: 'Hans Becker', account: options.address, network: options.network },
      remittanceText: 'Invoice 7',
    })

  if (res.status !== 201) throw new Error(`Payment was not created: ${res.status} ${JSON.stringify(res.body)}`)

  return String(res.body.id)
}

/** The body of a SEPA `POST /api/payments` from the funded customer. */
export function sepaPaymentBody(options: {
  readonly creditorAccount: string
  readonly amount: bigint
  readonly creditorName?: string
  readonly idempotencyKey?: string
}): object {
  return {
    idempotencyKey: options.idempotencyKey ?? randomUUID(),
    rail: RailName.Sepa,
    debitAccountId: CUSTOMER,
    amount: options.amount.toString(),
    currency: Currency.Eur,
    debtor: { name: 'Acme GmbH', account: DEBTOR_IBAN },
    creditor: { name: options.creditorName ?? 'Hans Becker', account: options.creditorAccount },
    remittanceText: 'Invoice 42',
  }
}

/** Creates a SEPA payment through `POST /api/payments` and returns its id. */
export async function createPayment(
  harness: Harness,
  options: { readonly creditorAccount: string; readonly amount: bigint; readonly creditorName?: string },
): Promise<string> {
  const res = await harness.api.post('/api/payments').set('cookie', cookieOf(OPS_ANA)).send(sepaPaymentBody(options))

  if (res.status !== 201) throw new Error(`Payment was not created: ${res.status} ${JSON.stringify(res.body)}`)

  return String(res.body.id)
}

/** Lets the simulated rails deliver everything that is due and waits until the events are applied. */
export async function deliverRailEvents(harness: Harness): Promise<void> {
  harness.clock.advance(PAST_ALL_DELAYS_MS)
  await harness.wiring.ticker.tick()
  await harness.wiring.railEvents.drain()
}

/** Runs a case processor until the queue is empty. */
export async function processAll(processor: CaseProcessor): Promise<number> {
  let processed = 0

  while (await processor.processNext()) processed += 1

  return processed
}

export async function balanceOf(harness: Harness, accountName: string): Promise<bigint> {
  return (await harness.ledger.getBalance(accountIdSchema.parse(accountName))).amount
}

/** The case of a payment, from the case table. */
export async function caseOf(
  harness: Harness,
  paymentId: string,
): Promise<{ readonly id: string; readonly status: string; readonly route: string }> {
  return harness.db
    .selectFrom('cases')
    .select(['id', 'status', 'route'])
    .where('payment_id', '=', paymentId)
    .executeTakeFirstOrThrow()
}

export async function paymentStatusOf(harness: Harness, paymentId: string): Promise<string> {
  const row = await harness.db
    .selectFrom('payments')
    .select('status')
    .where('id', '=', paymentId)
    .executeTakeFirstOrThrow()

  return row.status
}
