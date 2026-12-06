import type { PaymentStatus } from '../../../../contract/payments/payment.types'
import type { RailName } from '../../../../contract/rails/rail-types'
import { buildEvidence } from './build-evidence'

import type { ReasonCode } from '../../../../contract/rails/reason-codes'
import type { FixtureCategory, RawEvalFixture, RawExpected, RawParty } from '../eval-fixture/eval-fixture.types'

/** An earlier payment of the same debtor, on the same rail and in the same currency. */
export interface PriorPaymentSpec {
  readonly status: PaymentStatus
  /** Amount in major units. Defaults to the failed payment's amount. */
  readonly amount?: string
  /** Defaults to the failed payment's remittance text. */
  readonly remittanceText?: string
  /** Defaults to the failed payment's creditor. Set it to show where the customer paid successfully before. */
  readonly creditor?: RawParty
}

/** Everything that varies between fixtures. The builder fills in ids, dates, events and default parties. */
export interface FixtureSpec {
  readonly id: string
  readonly category: FixtureCategory
  readonly description: string
  readonly rail: RailName
  readonly reasonCode: ReasonCode
  /** Amount in major units, as typed by a person (`1250.00`). */
  readonly amount: string
  /** `returned` makes the payment a settled-then-returned SEPA payment. Defaults to `failed`. */
  readonly status?: typeof PaymentStatus.Failed | typeof PaymentStatus.Returned
  readonly debtor?: RawParty
  readonly creditor?: RawParty
  readonly remittanceText?: string
  readonly customerMessages?: readonly string[]
  /** Steps already taken on the case, such as a question already sent to the customer. */
  readonly caseHistory?: readonly string[]
  readonly priorPayments?: readonly PriorPaymentSpec[]
  readonly sanctionsMatch?: boolean
  readonly knownGap?: boolean
  readonly expected: RawExpected
}

/**
 * Builds the JSON-shaped form of one fixture from a compact spec.
 * @param spec - what differs from the defaults
 * @returns a fixture that `evalFixtureSchema` accepts
 */
export function buildFixture(spec: FixtureSpec): RawEvalFixture {
  return {
    id: spec.id,
    category: spec.category,
    description: spec.description,
    sanctionsMatch: spec.sanctionsMatch ?? false,
    knownGap: spec.knownGap ?? false,
    evidence: buildEvidence(spec),
    expected: spec.expected,
  }
}
