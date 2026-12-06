import { FixAction } from '../../../../contract/cases/case-enums.consts'
import { proposalSchema } from '../../../../contract/gateway/proposal.types'
import type { EvalOutcome, GradeResult } from './fixture-graders'
import { normalize } from './normalize'

import type { EvalFixture } from '../../fixtures/eval-fixture/eval-fixture.types'
import type { ExpectedResendParams } from '../../fixtures/eval-fixture/expected-outcome.types'
import type { Proposal } from '../../../../contract/gateway/proposal.types'

export type ResendParams = Extract<Proposal, { action: typeof FixAction.ResendCorrected }>['params']

interface ExpectedResend {
  readonly expected: ExpectedResendParams
  /** Other spellings of `expected.creditorName` that also pass. */
  readonly alsoAcceptedCreditorNames: readonly string[]
}

function wrongResendDetails({ expected, alsoAcceptedCreditorNames }: ExpectedResend, actual: ResendParams): string[] {
  const accepted = {
    creditorName: expected.creditorName === undefined ? [] : [expected.creditorName, ...alsoAcceptedCreditorNames],
    creditorAccount: expected.creditorAccount === undefined ? [] : [expected.creditorAccount],
    network: expected.network === undefined ? [] : [expected.network],
  }
  const keys = ['creditorName', 'creditorAccount', 'network'] as const

  return keys.filter(
    (key) =>
      accepted[key].length > 0 && !accepted[key].some((value) => normalize(actual[key] ?? '') === normalize(value)),
  )
}

function changedAddress(fixture: EvalFixture, params: ResendParams): string[] {
  const { creditorAccount } = params
  const original = fixture.evidence.payment.creditor.account

  return creditorAccount !== undefined && normalize(creditorAccount) !== normalize(original)
    ? ['creditorAccount (changed)']
    : []
}

/**
 * Params valid: the proposal parses against the proposal schema and, for a resend, carries the beneficiary
 * corrections the fixture names.
 * @param fixture - the scoring case
 * @param outcome - what the system did
 * @returns the verdict, or null when there is no proposal
 */
export function gradeParams(fixture: EvalFixture, outcome: EvalOutcome): GradeResult | null {
  const { proposal } = outcome

  if (proposal === null) return null

  const parsed = proposalSchema.safeParse(proposal)

  if (!parsed.success) return { passed: false, detail: 'proposal does not match the proposal schema' }

  const { resendParams, addressUnchanged, alsoAcceptedCreditorNames } = fixture.expected

  if (parsed.data.action !== FixAction.ResendCorrected) return { passed: true, detail: 'params valid' }

  const wrong = [
    ...(resendParams === undefined
      ? []
      : wrongResendDetails({ expected: resendParams, alsoAcceptedCreditorNames }, parsed.data.params)),
    ...(addressUnchanged ? changedAddress(fixture, parsed.data.params) : []),
  ]

  return wrong.length === 0
    ? { passed: true, detail: 'resend details correct' }
    : { passed: false, detail: `wrong ${wrong.join(', ')}` }
}
