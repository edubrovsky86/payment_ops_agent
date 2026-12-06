import { describePaymentStoreContract } from '../../testing/mocks/contracts/payment-store-contract'
import { MockClock } from '../../testing/mocks/mock-clock'
import { MockLedger } from '../../testing/mocks/mock-ledger'
import { AccountKind, LedgerReason } from '../../../contract/ledger/ledger-enums.consts'
import { accountIdSchema } from '../../../contract/ids/entity-ids.types'
import { Currency } from '../../../contract/money/currency'
import { toMinorUnits } from '../../../contract/money/minor-units'
import { MockPaymentStore } from './mock-payment-store'

import type { PaymentStoreContractFixture } from '../../testing/mocks/contracts/payment-store-contract'

const CUSTOMER = accountIdSchema.parse('customer_eur')
const FUNDING = accountIdSchema.parse('funding_eur')
const BALANCE = 50_000n

describePaymentStoreContract('MockPaymentStore', async (): Promise<PaymentStoreContractFixture> => {
  const clock = new MockClock()
  const ledger = new MockLedger(clock)

  ledger.addAccount({ id: CUSTOMER, name: 'customer_eur', kind: AccountKind.Customer, currency: Currency.Eur })
  ledger.addAccount({ id: FUNDING, name: 'funding_eur', kind: AccountKind.System, currency: Currency.Eur })

  await ledger.post({
    entries: [
      { accountId: FUNDING, amount: toMinorUnits(-BALANCE), currency: Currency.Eur },
      { accountId: CUSTOMER, amount: toMinorUnits(BALANCE), currency: Currency.Eur },
    ],
    idempotencyKey: 'funding',
    reason: LedgerReason.PaymentRelease,
  })

  return { store: new MockPaymentStore(ledger, () => clock.now()), accountId: CUSTOMER, balance: toMinorUnits(BALANCE) }
})
