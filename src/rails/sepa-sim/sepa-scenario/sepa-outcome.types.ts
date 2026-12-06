import { z } from 'zod'
import { RefusalReason } from '../../rail.types'
import { SepaReasonCode } from '../../../../contract/rails/reason-codes'

/** Kinds of outcome a scenario can give a payment. Stored in scenario files: values never change. */
export const SepaOutcomeType = {
  Settle: 'settle',
  Reject: 'reject',
  Refuse: 'refuse',
  SettleThenReturn: 'settleThenReturn',
} as const

export type SepaOutcomeType = (typeof SepaOutcomeType)[keyof typeof SepaOutcomeType]

/** Time from submit to settlement or rejection when a scenario gives no delay. A SEPA Credit Transfer is not instant. */
export const DEFAULT_SETTLE_DELAY_MS = 5_000

/** Time from settlement to the return when a scenario gives no delay. Returns come days later in real life. */
export const DEFAULT_RETURN_DELAY_MS = 60_000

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
