import { MockCaseOpener } from '../../testing/mocks/mockCaseOpener'
import { MockClock } from '../../testing/mocks/mockClock'
import { MockLedger } from '../../testing/mocks/mockLedger'
import { MockRail } from '../../testing/mocks/mockRail'
import { AccountKind, LedgerReason } from '../../../contract/ledger/ledgerEnums.consts'
import { RailName } from '../../../contract/rails/railTypes'
import { accountIdSchema } from '../../../contract/ids/entityIds.types'
import { Currency } from '../../../contract/money/currency'
import { toMinorUnits } from '../../../contract/money/minorUnits'
import { createLogger } from '../../logger/logger'
import { PaymentPoster } from '../postings/paymentPostings'
import { PaymentService } from '../creation/payment.service'
import { PaymentRecoveryService } from '../recovery/paymentRecovery.service'
import { RailEventService } from '../rail-events/railEvent.service'
import { MockPaymentStore } from './mockPaymentStore'

import type { MockRailOptions } from '../../testing/mocks/mockRail'
import type { CreatePaymentRequest } from '../paymentRecord.types'

/** Overrides for the harness's services. */
export interface HarnessOptions {
  readonly caseOpenTimeoutMs?: number
  readonly maxOpenCases?: number
}

export interface Harness {
  readonly ledger: MockLedger
  readonly rail: MockRail
  readonly store: MockPaymentStore
  readonly caseOpener: MockCaseOpener
  readonly service: PaymentService
  readonly handler: RailEventService
  readonly recovery: PaymentRecoveryService
  readonly clock: MockClock
}

export const CUSTOMER = accountIdSchema.parse('customer_eur')
export const FUNDING = accountIdSchema.parse('funding_eur')
const SYSTEM_NAMES = ['holds_sepa', 'suspense_sepa', 'rail_settlement_sepa']
export const FUNDED_MINOR_UNITS = 100_000n

/** Everything the payment tests need, wired with mocks. */
export async function buildHarness(
  outcome?: MockRailOptions['outcome'],
  options: HarnessOptions = {},
): Promise<Harness> {
  const { caseOpenTimeoutMs, maxOpenCases } = options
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
  const service = new PaymentService({
    store,
    poster,
    accounts: ledger,
    rails: [rail],
    clock,
    logger,
    ...(maxOpenCases === undefined ? {} : { maxOpenCases }),
  })

  const handler = new RailEventService({
    store,
    poster,
    caseOpener,
    rails: [rail],
    logger,
    delay: () => Promise.resolve(),
    ...(caseOpenTimeoutMs === undefined ? {} : { caseOpenTimeoutMs }),
  })

  const recovery = new PaymentRecoveryService({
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
