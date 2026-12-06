import { z } from 'zod'
import { ValidationError } from '../../../../contract/errors/app.errors'
import type { SepaOutcome } from './sepa-outcome.types'
import { sepaOutcomeSchema } from './sepa-outcome.types'

import type { RailInstruction } from '../../rail.types'

/** Which payments a rule applies to. At least one field is required, and all given fields must match. */
export const sepaMatchSchema = z
  .strictObject({
    paymentId: z.string().min(1).optional(),
    creditorAccount: z.string().min(1).optional(),
    debtorAccount: z.string().min(1).optional(),
  })
  .refine(
    (match) =>
      match.paymentId !== undefined || match.creditorAccount !== undefined || match.debtorAccount !== undefined,
    'A match needs at least one field',
  )

export type SepaMatch = z.infer<typeof sepaMatchSchema>

/** One rule of a scenario: payments that match get the outcome. */
export const sepaRuleSchema = z
  .object({
    match: sepaMatchSchema,
    outcome: sepaOutcomeSchema,
  })
  .strict()

/** A scenario file: the first matching rule decides, otherwise `default`. */
export const sepaScenarioSchema = z
  .object({
    name: z.string().min(1),
    default: sepaOutcomeSchema,
    rules: z.array(sepaRuleSchema),
  })
  .strict()

export type SepaScenario = z.infer<typeof sepaScenarioSchema>

function matches(match: SepaMatch, instruction: RailInstruction): boolean {
  return (
    (match.paymentId === undefined || match.paymentId === instruction.paymentId) &&
    (match.creditorAccount === undefined || match.creditorAccount === instruction.creditor.account) &&
    (match.debtorAccount === undefined || match.debtorAccount === instruction.debtor.account)
  )
}

/**
 * Finds what happens to an instruction.
 * @param scenario - the scenario
 * @param instruction - the payment to send
 * @returns the outcome of the first matching rule, or the scenario default
 */
export function outcomeFor(scenario: SepaScenario, instruction: RailInstruction): SepaOutcome {
  const rule = scenario.rules.find((candidate) => matches(candidate.match, instruction))
  return rule ? rule.outcome : scenario.default
}

/**
 * Validates scenario data.
 * @param data - parsed JSON
 * @returns the scenario
 * @throws ValidationError when the data is not a valid scenario
 */
export function parseScenario(data: unknown): SepaScenario {
  const result = sepaScenarioSchema.safeParse(data)
  if (!result.success) throw new ValidationError('Invalid SEPA scenario', { cause: result.error })

  return result.data
}
