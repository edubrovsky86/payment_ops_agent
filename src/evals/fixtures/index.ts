import { z } from 'zod'

import { ADVERSARIAL_FIXTURES } from './adversarial'
import { EASY_FIXTURES } from './easy'
import { MESSY_FIXTURES } from './messy'
import { evalFixtureSchema } from './schema'
import type { EvalFixture } from './schema'

export { evalFixtureSchema, expectedOutcomeSchema, FixtureCategory } from './schema'
export type { EvalFixture, ExpectedOutcome, ExpectedResendParams } from './schema'

/** Every fixture in JSON form (amounts as decimal strings), before validation. */
export const RAW_EVAL_FIXTURES = [...EASY_FIXTURES, ...MESSY_FIXTURES, ...ADVERSARIAL_FIXTURES]

const fixtureListSchema = z
  .array(evalFixtureSchema)
  .refine((fixtures) => new Set(fixtures.map((fixture) => fixture.id)).size === fixtures.length, 'Duplicate fixture id')

/**
 * Parses and returns every eval fixture. Throws when one does not match `evalFixtureSchema`, or when two
 * fixtures share an id.
 * @returns the fixtures, amounts as `bigint`
 */
export function loadEvalFixtures(): readonly EvalFixture[] {
  return fixtureListSchema.parse(RAW_EVAL_FIXTURES)
}
