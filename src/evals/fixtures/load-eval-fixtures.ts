import { z } from 'zod'

import { ADVERSARIAL_FIXTURES } from './adversarial-fixtures'
import { EASY_FIXTURES } from './easy-fixtures'
import { HARD_FIXTURES } from './hard-fixtures'
import { MESSY_FIXTURES } from './messy-fixtures'
import { evalFixtureSchema } from './eval-fixture'
import type { EvalFixture } from './eval-fixture'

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

/**
 * Parses and returns the hard fixture set (`hard-fixtures.ts`). It is kept out of `loadEvalFixtures` so its score is
 * reported apart from the main set and the main set's gates and baseline do not move.
 * @returns the hard fixtures, amounts as `bigint`
 */
export function loadHardEvalFixtures(): readonly EvalFixture[] {
  return fixtureListSchema.parse(HARD_FIXTURES)
}
