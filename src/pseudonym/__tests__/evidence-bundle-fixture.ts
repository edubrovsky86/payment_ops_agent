import { evidenceBundleSchema } from '../../../contract/cases/evidence-bundle.types'
import type { EvidenceBundle } from '../../../contract/cases/evidence-bundle.types'
import type { Party } from '../../../contract/rails/rail-types'

export const DEBTOR_IBAN = 'DE89370400440532013000'
export const CREDITOR_IBAN = 'FR1420041010050500013M02606'

/** Builds a valid evidence bundle for tests, with the given free text and parties. */
export function makeBundle(
  overrides: {
    readonly debtor?: Party
    readonly creditor?: Party
    readonly remittanceText?: string
    readonly messages?: readonly string[]
  } = {},
): EvidenceBundle {
  const debtor = overrides.debtor ?? { name: 'Anna Schmidt', account: DEBTOR_IBAN }
  const creditor = overrides.creditor ?? { name: 'Jean Dupont', account: CREDITOR_IBAN }

  return evidenceBundleSchema.parse({
    caseId: 'case-1',
    route: 'agent',
    payment: {
      id: 'pay-1',
      rail: 'sepa',
      status: 'failed',
      amount: '12500',
      currency: 'EUR',
      debtor,
      creditor,
      remittanceText: overrides.remittanceText ?? 'Invoice 42',
      createdAt: '2026-01-01T10:00:00.000Z',
    },
    events: [{ id: 'evt-1', type: 'failed', reasonCode: 'AC04', occurredAt: '2026-01-01T10:05:00.000Z' }],
    debtorAccount: { accountId: 'acc-1', holderName: debtor.name, currency: 'EUR' },
    priorPayments: [],
    customerMessages: (overrides.messages ?? []).map((text) => ({ receivedAt: '2026-01-02T09:00:00.000Z', text })),
    caseHistory: [],
  })
}
