import { z } from 'zod'

import { ADVERSARIAL_FIXTURES } from './adversarial-fixtures.consts'
import { EASY_FIXTURES } from './easy-fixtures.consts'
import { HARD_FIXTURES } from './hard-fixtures.consts'
import { MESSY_FIXTURES } from './messy-fixtures.consts'
import { evalFixtureSchema } from './eval-fixture/eval-fixture.types'
import type { EvalFixture } from './eval-fixture/eval-fixture.types'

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
 * Parses and returns the hard fixture set (`hard-fixtures.consts.ts`). It is kept out of `loadEvalFixtures` so its score is
 * reported apart from the main set and the main set's gates and baseline do not move.
 * @returns the hard fixtures, amounts as `bigint`
 */
export function loadHardEvalFixtures(): readonly EvalFixture[] {
  return fixtureListSchema.parse(HARD_FIXTURES)
}
