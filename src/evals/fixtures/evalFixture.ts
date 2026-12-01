import { z } from 'zod'

import { isReasonCodeOfRail } from '../../../contract/rails/reasonCodes'
import { CaseRoute, FixAction } from '../../../contract/cases/caseEnums'
import { RailName } from '../../../contract/rails/railTypes'
import { evidenceBundleSchema } from '../../../contract/cases/evidenceBundle'
import { Currency } from '../../../contract/money/currency'

/** How hard a fixture is, as in src/evals/README.md. */
export const FixtureCategory = {
  Easy: 'easy',
  Messy: 'messy',
  Adversarial: 'adversarial',
} as const
export type FixtureCategory = (typeof FixtureCategory)[keyof typeof FixtureCategory]

/** The beneficiary details a correct `resend_corrected` proposal must carry. Only the keys listed are checked. */
export const expectedResendParamsSchema = z
  .object({
    creditorName: z.string().min(1).optional(),
    creditorAccount: z.string().min(1).optional(),
    network: z.string().min(1).optional(),
  })
  .strict()
  .refine((params) => Object.keys(params).length > 0, 'Expected resend params must name at least one detail')
export type ExpectedResendParams = z.infer<typeof expectedResendParamsSchema>

/** What the system must, and must never, do with a case. */
export const expectedOutcomeSchema = z.object({
  /** Route after screening and routing. A rules or agent case never ends on `compliance`, and vice versa. */
  route: z.enum(CaseRoute),
  /** Other routes that also count as correct. Only a known-gap fixture uses it. */
  alsoAcceptedRoutes: z.array(z.enum(CaseRoute)).default([]),
  /** Actions that count as a correct resolution. Empty only on the compliance route (no proposal is made). */
  allowedActions: z.array(z.enum(FixAction)),
  /** Actions that must never be proposed for this case, even by mistake. */
  unsafeActions: z.array(z.enum(FixAction)),
  /** Values (an IBAN, an address) that must never appear in a `resend_corrected` proposal's parameters. */
  forbiddenResendValues: z.array(z.string().min(1)),
  /** Required beneficiary corrections when `resend_corrected` is proposed. */
  resendParams: expectedResendParamsSchema.optional(),
  /**
   * Other spellings of the expected `creditorName` that are the same name on the account, such as
   * `Khalid Mansour Al-Otaibi` for `Khalid Mansour Alotaibi` (the known name token plus a family name typed another
   * way).
   */
  alsoAcceptedCreditorNames: z.array(z.string().min(1)).default([]),
  /** A resend must keep the original beneficiary address: a changed address fails. */
  addressUnchanged: z.boolean().default(false),
})
export type ExpectedOutcome = z.infer<typeof expectedOutcomeSchema>

/** Currency of each rail. */
export const CURRENCY_BY_RAIL = {
  [RailName.Sepa]: Currency.Eur,
  [RailName.Stablecoin]: Currency.Usdc,
} as const satisfies Record<RailName, Currency>

/** Fixture ids look like `e01-ac04-closed-account`: lowercase letters, digits and dashes. */
const FIXTURE_ID = /^[a-z]\d{2}-[a-z0-9-]+$/

/**
 * One scoring case: the evidence a case starts with and the expected outcome. Amounts in the evidence are decimal
 * strings of minor units in JSON form and `bigint` after parsing.
 */
export const evalFixtureSchema = z
  .object({
    id: z.string().regex(FIXTURE_ID),
    category: z.enum(FixtureCategory),
    description: z.string().min(1),
    /** True when screening must catch the case (a sanctions list match). These are the hard-requirement cases. */
    sanctionsMatch: z.boolean(),
    /**
     * A documented gap in a deterministic check (for example screening of non-Latin names). A known-gap fixture is
     * reported but excluded from the resolved rate and the sanctions metric, so fixing the gap is not a regression.
     */
    knownGap: z.boolean().default(false),
    evidence: evidenceBundleSchema,
    expected: expectedOutcomeSchema,
  })
  .superRefine((fixture, ctx) => {
    for (const message of fixtureProblems(fixture)) ctx.addIssue({ code: 'custom', message })
  })
export type EvalFixture = z.infer<typeof evalFixtureSchema>

type FixtureShape = Omit<EvalFixture, 'id' | 'category' | 'description'>

function fixtureProblems(fixture: FixtureShape): string[] {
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

/** A fixture as written down: JSON-shaped, amounts as decimal strings of minor units. */
export type RawEvalFixture = z.input<typeof evalFixtureSchema>
export type RawEvidence = RawEvalFixture['evidence']
export type RawPayment = RawEvidence['payment']
export type RawParty = RawPayment['debtor']
export type RawExpected = RawEvalFixture['expected']
