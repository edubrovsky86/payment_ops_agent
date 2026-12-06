import { z } from 'zod'
import { evidenceBundleSchema } from '../../../../contract/cases/evidence-bundle.types'
import { expectedOutcomeSchema } from './expected-outcome.types'
import { fixtureProblems } from './fixture-problems'

/** How hard a fixture is, as in src/evals/README.md. */
export const FixtureCategory = {
  Easy: 'easy',
  Messy: 'messy',
  Adversarial: 'adversarial',
} as const

export type FixtureCategory = (typeof FixtureCategory)[keyof typeof FixtureCategory]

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

export type FixtureShape = Omit<EvalFixture, 'id' | 'category' | 'description'>

/** A fixture as written down: JSON-shaped, amounts as decimal strings of minor units. */
export type RawEvalFixture = z.input<typeof evalFixtureSchema>

export type RawEvidence = RawEvalFixture['evidence']

export type RawPayment = RawEvidence['payment']

export type RawParty = RawPayment['debtor']

export type RawExpected = RawEvalFixture['expected']
