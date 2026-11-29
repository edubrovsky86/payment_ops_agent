import { MockCaseOpener } from '../../testing/mocks/mock-case-opener'
import { MockClock } from '../../testing/mocks/mock-clock'
import { MockLedger } from '../../testing/mocks/mock-ledger'
import { MockRail } from '../../testing/mocks/mock-rail'
import { AccountKind, LedgerReason, RailName } from '../../types/constants'
import { accountIdSchema } from '../../types/ids'
import { Currency, toMinorUnits } from '../../types/money'
import { createLogger } from '../../logger'
import { PaymentPoster } from '../payment-poster'
import { PaymentService } from '../payment-service'
import { PaymentRecovery } from '../paymentRecovery'
import { RailEventHandler } from '../rail-event-handler'
import { MockPaymentStore } from './mock-payment-store'

import type { MockRailOptions } from '../../testing/mocks/mock-rail'
import type { CreatePaymentRequest } from '../paymentStore'

export const CUSTOMER = accountIdSchema.parse('customer_eur')
export const FUNDING = accountIdSchema.parse('funding_eur')
const SYSTEM_NAMES = ['holds_sepa', 'suspense_sepa', 'rail_settlement_sepa']
export const FUNDED_MINOR_UNITS = 100_000n

/** Everything the payment tests need, wired with mocks. */
export async function buildHarness(outcome?: MockRailOptions['outcome'], caseOpenTimeoutMs?: number): Promise<Harness> {
  const clock = new MockClock()
  const ledger = new MockLedger(clock)
  const accounts = [
    { id: CUSTOMER, name: 'customer_eur', kind: AccountKind.Customer },
    { id: FUNDING, name: 'funding_eur', kind: AccountKind.System },
    ...SYSTEM_NAMES.map((name) => ({ id: accountIdSchema.parse(name), name, kind: AccountKind.System })),
  ]
  for (const account of accounts) ledger.addAccount({ ...account, currency: Currency.Eur })
  for (const role of ['holds', 'suspense', 'rail_settlement']) {
    const name = `${role}_stable`
    ledger.addAccount({ id: accountIdSchema.parse(name), name, kind: AccountKind.System, currency: Currency.Usdc })
  }
  await ledger.post({
    entries: [
      { accountId: FUNDING, amount: toMinorUnits(-FUNDED_MINOR_UNITS), currency: Currency.Eur },
      { accountId: CUSTOMER, amount: toMinorUnits(FUNDED_MINOR_UNITS), currency: Currency.Eur },
    ],
    idempotencyKey: 'funding',
    reason: LedgerReason.PaymentRelease,
  })
  const rail = new MockRail({ name: RailName.Sepa, clock, ...(outcome ? { outcome } : {}) })
  const store = new MockPaymentStore(ledger, () => clock.now())
  const poster = new PaymentPoster(ledger)
  const caseOpener = new MockCaseOpener()
  const logger = createLogger('silent')
  const service = new PaymentService({ store, poster, accounts: ledger, rails: [rail], clock, logger })
  const handler = new RailEventHandler({
    store,
    poster,
    caseOpener,
    rails: [rail],
    logger,
    delay: () => Promise.resolve(),
    ...(caseOpenTimeoutMs === undefined ? {} : { caseOpenTimeoutMs }),
  })
  const recovery = new PaymentRecovery({
    store,
    submitter: service,
    replayer: handler,
    caseOpener,
    clock,
    logger,
    ...(caseOpenTimeoutMs === undefined ? {} : { caseOpenTimeoutMs }),
  })
  return { ledger, rail, store, caseOpener, service, handler, recovery, clock }
}

export interface Harness {
  readonly ledger: MockLedger
  readonly rail: MockRail
  readonly store: MockPaymentStore
  readonly caseOpener: MockCaseOpener
  readonly service: PaymentService
  readonly handler: RailEventHandler
  readonly recovery: PaymentRecovery
  readonly clock: MockClock
}

export function sepaRequest(idempotencyKey: string, amount = 10_000n): CreatePaymentRequest {
  return {
    idempotencyKey,
    rail: RailName.Sepa,
    debitAccountId: CUSTOMER,
    amount: toMinorUnits(amount),
    currency: Currency.Eur,
    debtor: { name: 'Acme', account: 'DE00000000000000000099' },
    creditor: { name: 'Bob', account: 'DE00000000000000000001' },
    remittanceText: 'Invoice 1',
  }
}

/** Balances of the accounts a payment touches, in minor units. */
export async function balances(ledger: MockLedger): Promise<Record<string, bigint>> {
  const result: Record<string, bigint> = {}
  for (const name of ['customer_eur', ...SYSTEM_NAMES]) {
    result[name] = (await ledger.getBalance(accountIdSchema.parse(name === 'customer_eur' ? CUSTOMER : name))).amount
  }
  return result
}
