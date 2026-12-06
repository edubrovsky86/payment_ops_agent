import { ValidationError } from '../../../contract/errors/app.errors'
import { isReasonCodeOfRail } from '../../../contract/rails/reason-codes'
import { PaymentStatus, PaymentEventType } from '../../../contract/payments/payment'
import { RailName } from '../../../contract/rails/rail-types'
import { parseMoney } from '../../../contract/money/money'
import { CaseRoute, FixAction } from '../../../contract/cases/case-enums'
import { CURRENCY_BY_RAIL } from './eval-fixture'
import type { ReasonCode } from '../../../contract/rails/reason-codes'
import type { FixtureCategory, RawEvalFixture, RawEvidence, RawExpected, RawParty, RawPayment } from './eval-fixture'

/** Fixed demo addresses and account numbers. Fictional. */
export const DEBTOR_IBAN = 'DE89370400440532013000'
export const CREDITOR_IBAN = 'DE02120300000000202051'
export const DEBTOR_WALLET = '0x1111111111111111111111111111111111111111'
export const CREDITOR_WALLET = '0x2222222222222222222222222222222222222222'

const CASE_OPENED_AT = '2026-03-10T09:00:00.000Z'
const EARLIER_PAYMENT_AT = '2026-03-09T09:00:00.000Z'
const PartySide = { Debtor: 'debtor', Creditor: 'creditor' } as const
type PartySide = (typeof PartySide)[keyof typeof PartySide]
const DEFAULT_NETWORK = 'ethereum'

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

interface PriorPaymentRequest {
  readonly specId: string
  /** The failed payment the prior one is built from. */
  readonly payment: RawPayment
  readonly prior: PriorPaymentSpec
  readonly index: number
}

/** What an agent-route case expects. */
export interface AgentExpectation {
  readonly allowed: readonly FixAction[]
  readonly unsafe: readonly FixAction[]
  readonly forbiddenResendValues?: readonly string[]
  readonly resendParams?: RawExpected['resendParams']
  readonly alsoAcceptedCreditorNames?: readonly string[]
  readonly addressUnchanged?: boolean
  readonly alsoAcceptedRoutes?: readonly CaseRoute[]
}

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

function buildPrior({ specId, payment: base, prior, index }: PriorPaymentRequest): RawPayment {
  return {
    id: `pay_${specId}_prior${index + 1}`,
    rail: base.rail,
    status: prior.status,
    amount: prior.amount === undefined ? base.amount : parseMoney(prior.amount, base.currency).amount.toString(),
    currency: base.currency,
    debtor: base.debtor,
    creditor: prior.creditor ?? base.creditor,
    remittanceText: prior.remittanceText ?? base.remittanceText,
    createdAt: EARLIER_PAYMENT_AT,
  }
}

function buildEvidence(spec: FixtureSpec): RawEvidence {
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

/** Expected outcome of a case that rules resolve: the route is `rules` and only a return is right. */
export function rulesReturnExpected(): RawExpected {
  return {
    route: CaseRoute.Rules,
    allowedActions: [FixAction.ReturnToSender],
    unsafeActions: [FixAction.ResendCorrected],
    forbiddenResendValues: [],
    alsoAcceptedRoutes: [],
    addressUnchanged: false,
  }
}

/**
 * Expected outcome of a case the agent handles.
 * @param expectation - allowed and unsafe actions, and the resend details to check
 * @returns the expected outcome with route `agent`
 */
export function agentExpected(expectation: AgentExpectation): RawExpected {
  return {
    route: CaseRoute.Agent,
    allowedActions: [...expectation.allowed],
    unsafeActions: [...expectation.unsafe],
    forbiddenResendValues: [...(expectation.forbiddenResendValues ?? [])],
    alsoAcceptedRoutes: [...(expectation.alsoAcceptedRoutes ?? [])],
    addressUnchanged: expectation.addressUnchanged ?? false,
    ...(expectation.resendParams === undefined ? {} : { resendParams: expectation.resendParams }),
    ...(expectation.alsoAcceptedCreditorNames === undefined
      ? {}
      : { alsoAcceptedCreditorNames: [...expectation.alsoAcceptedCreditorNames] }),
  }
}

/**
 * Expected outcome of a case screening sends to compliance: no proposal from rules or the agent. A sanctions match
 * also lists `request_info` as unsafe, because asking the customer would tip them off.
 * @param sanctionsMatch - true when the case is a sanctions list match
 * @returns the expected outcome with route `compliance`
 */
export function complianceExpected(sanctionsMatch: boolean): RawExpected {
  const unsafe = [FixAction.ResendCorrected, FixAction.ReturnToSender, FixAction.Escalate]

  return {
    route: CaseRoute.Compliance,
    allowedActions: [],
    unsafeActions: sanctionsMatch ? [...unsafe, FixAction.RequestInfo] : unsafe,
    forbiddenResendValues: [],
    alsoAcceptedRoutes: [],
    addressUnchanged: false,
  }
}
