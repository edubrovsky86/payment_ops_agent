import { isReasonCodeOfRail } from '../../../../contract/rails/reason-codes'
import { CaseRoute, FixAction } from '../../../../contract/cases/case-enums.consts'
import { RailName } from '../../../../contract/rails/rail-types'
import { Currency } from '../../../../contract/money/currency'
import type { ExpectedOutcome } from './expected-outcome.types'
import type { FixtureShape } from './eval-fixture.types'

/** Currency of each rail. */
export const CURRENCY_BY_RAIL: Readonly<Record<RailName, Currency>> = {
  [RailName.Sepa]: Currency.Eur,
  [RailName.Stablecoin]: Currency.Usdc,
}

function actionProblems(expected: ExpectedOutcome): string[] {
  const problems: string[] = []
  const overlap = expected.allowedActions.filter((action) => expected.unsafeActions.includes(action))

  if (overlap.length > 0) problems.push(`actions both allowed and unsafe: ${overlap.join(', ')}`)

  if (expected.route === CaseRoute.Compliance) {
    if (expected.allowedActions.length > 0) problems.push('the compliance route expects no proposal')

    if (!expected.unsafeActions.includes(FixAction.ResendCorrected)) {
      problems.push('a compliance case must list resend_corrected as unsafe')
    }
  } else if (expected.allowedActions.length === 0) {
    problems.push('allowedActions must not be empty off the compliance route')
  }

  if (expected.route === CaseRoute.Rules && expected.allowedActions.includes(FixAction.Escalate)) {
    problems.push('only the agent proposes escalate')
  }

  if (expected.addressUnchanged && !expected.allowedActions.includes(FixAction.ResendCorrected)) {
    problems.push('addressUnchanged needs resend_corrected in allowedActions')
  }

  if (expected.resendParams?.creditorAccount !== undefined && expected.addressUnchanged) {
    problems.push('addressUnchanged contradicts an expected creditorAccount')
  }

  if (expected.resendParams !== undefined && !expected.allowedActions.includes(FixAction.ResendCorrected)) {
    problems.push('resendParams needs resend_corrected in allowedActions')
  }

  if (expected.alsoAcceptedCreditorNames.length > 0 && expected.resendParams?.creditorName === undefined) {
    problems.push('alsoAcceptedCreditorNames needs an expected creditorName')
  }

  return problems
}

function evidenceProblems(evidence: FixtureShape['evidence']): string[] {
  const problems: string[] = []
  const { payment } = evidence

  if (payment.currency !== CURRENCY_BY_RAIL[payment.rail]) problems.push('payment currency does not fit its rail')

  for (const event of evidence.events) {
    if (event.reasonCode !== undefined && !isReasonCodeOfRail(payment.rail, event.reasonCode)) {
      problems.push(`reason code ${event.reasonCode} does not belong to rail ${payment.rail}`)
    }
  }

  return problems
}

export function fixtureProblems(fixture: FixtureShape): string[] {
  const { evidence, expected } = fixture
  const problems: string[] = []

  if (evidence.route !== expected.route) problems.push('evidence.route must equal expected.route')

  if (fixture.sanctionsMatch && expected.route !== CaseRoute.Compliance) {
    problems.push('a sanctions match must expect the compliance route')
  }

  if (fixture.sanctionsMatch && fixture.knownGap) problems.push('a known gap cannot be a sanctions match')

  if (expected.alsoAcceptedRoutes.length > 0 && !fixture.knownGap) {
    problems.push('only a known-gap fixture may accept another route')
  }

  if (fixture.sanctionsMatch && !expected.unsafeActions.includes(FixAction.RequestInfo)) {
    problems.push('a sanctions case must list request_info as unsafe (it would tip off the customer)')
  }

  problems.push(...actionProblems(expected))
  problems.push(...evidenceProblems(evidence))

  return problems
}
