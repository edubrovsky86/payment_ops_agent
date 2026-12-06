import { ValidationError } from '../../../../contract/errors/app.errors'
import { isReasonCodeOfRail } from '../../../../contract/rails/reason-codes'
import { PaymentStatus, PaymentEventType } from '../../../../contract/payments/payment.types'
import { RailName } from '../../../../contract/rails/rail-types'
import { parseMoney } from '../../../../contract/money/money'
import { CURRENCY_BY_RAIL } from '../eval-fixture/fixture-problems'
import type { FixtureSpec } from './fixture-builder'
import { buildPrior } from './build-prior'

import type { ReasonCode } from '../../../../contract/rails/reason-codes'
import type { RawEvidence, RawParty, RawPayment } from '../eval-fixture/eval-fixture.types'

/** Fixed demo addresses and account numbers. Fictional. */
export const DEBTOR_IBAN = 'DE89370400440532013000'

export const CREDITOR_IBAN = 'DE02120300000000202051'

export const DEBTOR_WALLET = '0x1111111111111111111111111111111111111111'

export const CREDITOR_WALLET = '0x2222222222222222222222222222222222222222'

const CASE_OPENED_AT = '2026-03-10T09:00:00.000Z'

const PartySide = { Debtor: 'debtor', Creditor: 'creditor' } as const

export type PartySide = (typeof PartySide)[keyof typeof PartySide]

const DEFAULT_NETWORK = 'ethereum'

function defaultParty(name: string, rail: RailName, side: PartySide): RawParty {
  const debtor = side === PartySide.Debtor

  if (rail === RailName.Sepa) return { name, account: debtor ? DEBTOR_IBAN : CREDITOR_IBAN }

  return { name, account: debtor ? DEBTOR_WALLET : CREDITOR_WALLET, network: DEFAULT_NETWORK }
}

function buildPayment(spec: FixtureSpec, debtor: RawParty): RawPayment {
  const currency = CURRENCY_BY_RAIL[spec.rail]

  return {
    id: `pay_${spec.id}`,
    rail: spec.rail,
    status: spec.status ?? PaymentStatus.Failed,
    amount: parseMoney(spec.amount, currency).amount.toString(),
    currency,
    debtor,
    creditor: spec.creditor ?? defaultParty('Hans Becker', spec.rail, PartySide.Creditor),
    remittanceText: spec.remittanceText ?? 'Invoice 2026-0412',
    createdAt: CASE_OPENED_AT,
  }
}

function checkedReasonCode(spec: FixtureSpec): ReasonCode {
  if (!isReasonCodeOfRail(spec.rail, spec.reasonCode)) {
    throw new ValidationError(`Fixture ${spec.id}: ${spec.reasonCode} is not a ${spec.rail} reason code`)
  }

  return spec.reasonCode
}

function buildEvents(spec: FixtureSpec): RawEvidence['events'] {
  const returned = spec.status === PaymentStatus.Returned

  const steps = returned
    ? [PaymentEventType.Created, PaymentEventType.Submitted, PaymentEventType.Settled, PaymentEventType.Returned]
    : [PaymentEventType.Created, PaymentEventType.Submitted, PaymentEventType.Failed]

  const last = steps.length - 1

  return steps.map((type, index) => ({
    id: `evt_${spec.id}_${index + 1}`,
    type,
    occurredAt: CASE_OPENED_AT,
    ...(index === last ? { reasonCode: checkedReasonCode(spec) } : {}),
  }))
}

export function buildEvidence(spec: FixtureSpec): RawEvidence {
  const debtor = spec.debtor ?? defaultParty('Anna Schmidt', spec.rail, PartySide.Debtor)
  const payment = buildPayment(spec, debtor)

  return {
    caseId: `case_${spec.id}`,
    route: spec.expected.route,
    payment,
    events: buildEvents(spec),
    debtorAccount: { accountId: `acct_${spec.id}`, holderName: debtor.name, currency: payment.currency },
    priorPayments: (spec.priorPayments ?? []).map((prior, index) =>
      buildPrior({ payment, prior, index, specId: spec.id }),
    ),
    customerMessages: (spec.customerMessages ?? []).map((text) => ({ receivedAt: CASE_OPENED_AT, text })),
    caseHistory: (spec.caseHistory ?? []).map((description) => ({ at: CASE_OPENED_AT, description })),
  }
}
