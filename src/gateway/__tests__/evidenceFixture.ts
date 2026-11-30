import { CaseRoute } from '../../../contract/cases/caseRoute'
import { evidenceBundleSchema } from '../../../contract/cases/evidenceBundle'
import { PaymentStatus } from '../../../contract/payments/paymentStatus'
import { RailName } from '../../../contract/rails/railName'
import { Currency } from '../../../contract/money/currency'

import type { EvidenceBundle } from '../../../contract/cases/evidenceBundle'

export const CREDITOR_IBAN = 'FR1420041010050500013M02606'
export const DEBTOR_IBAN = 'DE89370400440532013000'
const AT = '2026-01-01T10:00:00.000Z'

interface FixtureOptions {
  readonly rail?: RailName
  readonly route?: CaseRoute
  readonly amount?: bigint
}

/** A failed payment of 100.00 EUR (or USDC on the stablecoin rail) with the case evidence around it. */
export function evidenceFixture(options: FixtureOptions = {}): EvidenceBundle {
  const rail = options.rail ?? RailName.Sepa
  const currency = rail === RailName.Sepa ? Currency.Eur : Currency.Usdc

  return evidenceBundleSchema.parse({
    caseId: 'case-1',
    route: options.route ?? CaseRoute.Agent,
    payment: {
      id: 'payment-1',
      rail,
      status: PaymentStatus.Failed,
      amount: String(options.amount ?? 10_000n),
      currency,
      debtor: { name: 'Ada Lovelace', account: DEBTOR_IBAN },
      creditor: { name: 'Bob Smith', account: CREDITOR_IBAN },
      remittanceText: 'Invoice 42',
      createdAt: AT,
    },
    events: [],
    debtorAccount: { accountId: 'customer-eur', holderName: 'Ada Lovelace', currency },
    priorPayments: [],
    customerMessages: [],
    caseHistory: [],
  })
}
