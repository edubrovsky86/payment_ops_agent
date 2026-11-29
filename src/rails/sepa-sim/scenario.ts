import { readFile } from 'node:fs/promises'

import { z } from 'zod'

import { ValidationError } from '../../errors'
import { SepaReasonCode } from '../reason-codes'
import { RefusalReason } from '../types'
import type { RailInstruction } from '../types'
import { DEFAULT_RETURN_DELAY_MS, DEFAULT_SETTLE_DELAY_MS, SepaOutcomeType } from './constants'

const sepaReasonCodeSchema = z.enum(SepaReasonCode)
const delaySchema = z.number().int().nonnegative()

const settleSchema = z
  .object({
    type: z.literal(SepaOutcomeType.Settle),
    delayMs: delaySchema.default(DEFAULT_SETTLE_DELAY_MS),
  })
  .strict()

const rejectSchema = z
  .object({
    type: z.literal(SepaOutcomeType.Reject),
    reasonCode: sepaReasonCodeSchema,
    delayMs: delaySchema.default(DEFAULT_SETTLE_DELAY_MS),
  })
  .strict()

const refuseSchema = z
  .object({
    type: z.literal(SepaOutcomeType.Refuse),
    reason: z.enum(RefusalReason),
  })
  .strict()

const settleThenReturnSchema = z
  .object({
    type: z.literal(SepaOutcomeType.SettleThenReturn),
    reasonCode: sepaReasonCodeSchema,
    delayMs: delaySchema.default(DEFAULT_SETTLE_DELAY_MS),
    returnDelayMs: delaySchema.default(DEFAULT_RETURN_DELAY_MS),
  })
  .strict()

/** What happens to a payment: it settles, is rejected, is refused up front, or settles and is returned. */
export const sepaOutcomeSchema = z.discriminatedUnion('type', [
  settleSchema,
  rejectSchema,
  refuseSchema,
  settleThenReturnSchema,
])
export type SepaOutcome = z.infer<typeof sepaOutcomeSchema>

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
export type SepaRule = z.infer<typeof sepaRuleSchema>

/** A scenario file: the first matching rule decides, otherwise `default`. */
export const sepaScenarioSchema = z
  .object({
    name: z.string().min(1),
    default: sepaOutcomeSchema,
    rules: z.array(sepaRuleSchema),
  })
  .strict()
export type SepaScenario = z.infer<typeof sepaScenarioSchema>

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

/**
 * Reads and validates a scenario JSON file.
 * @param path - path of the file
 * @returns the scenario
 * @throws ValidationError when the file cannot be read, is not JSON, or is not a valid scenario
 */
export async function loadScenarioFile(path: string): Promise<SepaScenario> {
  const text = await readText(path)
  return parseScenario(parseJson(text, path))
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

function matches(match: SepaMatch, instruction: RailInstruction): boolean {
  return (
    (match.paymentId === undefined || match.paymentId === instruction.paymentId) &&
    (match.creditorAccount === undefined || match.creditorAccount === instruction.creditor.account) &&
    (match.debtorAccount === undefined || match.debtorAccount === instruction.debtor.account)
  )
}

async function readText(path: string): Promise<string> {
  try {
    return await readFile(path, 'utf8')
  } catch (cause) {
    throw new ValidationError(`Cannot read SEPA scenario file ${path}`, { cause })
  }
}

function parseJson(text: string, path: string): unknown {
  try {
    return JSON.parse(text)
  } catch (cause) {
    throw new ValidationError(`SEPA scenario file ${path} is not valid JSON`, { cause })
  }
}
