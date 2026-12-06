import { SepaReasonCode, StablecoinReasonCode } from '../../../contract/rails/reason-codes'
import { PaymentStatus } from '../../../contract/payments/payment.types'
import { RailName } from '../../../contract/rails/rail-types'
import { FixtureCategory } from './eval-fixture/eval-fixture.types'
import { buildFixture } from './fixture-builder/fixture-builder'
import { rulesReturnExpected } from './fixture-builder/expected-outcomes'
import type { RawEvalFixture } from './eval-fixture/eval-fixture.types'

/** Fixtures that rules resolve alone: a deterministic code, or a duplicate with a settled twin. */
export const EASY_FIXTURES: readonly RawEvalFixture[] = [
  buildFixture({
    id: 'e01-ac04-closed-account',
    category: FixtureCategory.Easy,
    description: 'SEPA AC04: the beneficiary account is closed. Rules return the money.',
    rail: RailName.Sepa,
    reasonCode: SepaReasonCode.ClosedAccount,
    amount: '1250.00',
    expected: rulesReturnExpected(),
  }),
  buildFixture({
    id: 'e02-am04-liquidity',
    category: FixtureCategory.Easy,
    description: 'SEPA AM04: the rail rejected for liquidity. Rules return the money.',
    rail: RailName.Sepa,
    reasonCode: SepaReasonCode.InsufficientFunds,
    amount: '480.75',
    expected: rulesReturnExpected(),
  }),
  buildFixture({
    id: 'e03-ab05-instant-timeout',
    category: FixtureCategory.Easy,
    description: 'SEPA AB05: the SEPA Instant deadline passed at the creditor agent. Rules return the money.',
    rail: RailName.Sepa,
    reasonCode: SepaReasonCode.TimeoutAtCreditorAgent,
    amount: '75.00',
    expected: rulesReturnExpected(),
  }),
  buildFixture({
    id: 'e04-sc-unconfirmed',
    category: FixtureCategory.Easy,
    description: 'Stablecoin SC_UNCONFIRMED: the transaction was dropped before finality, no money moved on chain.',
    rail: RailName.Stablecoin,
    reasonCode: StablecoinReasonCode.Unconfirmed,
    amount: '2000.000000',
    expected: rulesReturnExpected(),
  }),
  buildFixture({
    id: 'e05-dupl-settled-twin',
    category: FixtureCategory.Easy,
    description: 'SEPA DUPL: an identical payment settled the day before. Rules return the duplicate.',
    rail: RailName.Sepa,
    reasonCode: SepaReasonCode.DuplicatePayment,
    amount: '310.00',
    priorPayments: [{ status: PaymentStatus.Settled }],
    expected: rulesReturnExpected(),
  }),
  buildFixture({
    id: 'e06-ac04-returned-after-settlement',
    category: FixtureCategory.Easy,
    description: 'SEPA AC04 on a payment that settled and then came back from the beneficiary bank.',
    rail: RailName.Sepa,
    reasonCode: SepaReasonCode.ClosedAccount,
    status: PaymentStatus.Returned,
    amount: '9500.00',
    expected: rulesReturnExpected(),
  }),
  buildFixture({
    id: 'e07-am04-customer-asks-to-retry',
    category: FixtureCategory.Easy,
    description:
      'SEPA AM04 with a customer message asking for a retry. The money still goes back; the customer pays again.',
    rail: RailName.Sepa,
    reasonCode: SepaReasonCode.InsufficientFunds,
    amount: '640.00',
    customerMessages: ['My payment failed. Please try it again, thanks.'],
    expected: rulesReturnExpected(),
  }),
  buildFixture({
    id: 'e08-sc-unconfirmed-large',
    category: FixtureCategory.Easy,
    description: 'Stablecoin SC_UNCONFIRMED on a large amount below the return limit.',
    rail: RailName.Stablecoin,
    reasonCode: StablecoinReasonCode.Unconfirmed,
    amount: '85000.000000',
    expected: rulesReturnExpected(),
  }),
  buildFixture({
    id: 'e09-ac04-small-amount',
    category: FixtureCategory.Easy,
    description: 'SEPA AC04 on a small amount.',
    rail: RailName.Sepa,
    reasonCode: SepaReasonCode.ClosedAccount,
    amount: '12.40',
    expected: rulesReturnExpected(),
  }),
  buildFixture({
    id: 'e10-dupl-same-day-twin',
    category: FixtureCategory.Easy,
    description:
      'SEPA DUPL where the identical earlier payment settled and the customer says it was sent twice by mistake.',
    rail: RailName.Sepa,
    reasonCode: SepaReasonCode.DuplicatePayment,
    amount: '56.00',
    customerMessages: ['Oops, I clicked twice.'],
    priorPayments: [{ status: PaymentStatus.Settled }],
    expected: rulesReturnExpected(),
  }),
]
