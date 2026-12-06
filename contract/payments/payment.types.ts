import { z } from 'zod'

import { paymentIdSchema, railEventIdSchema } from '../ids/entity-ids.types'
import { currencySchema } from '../money/currency'
import { positiveMinorUnitsSchema } from '../money/minor-units'
import { RailName, partySchema } from '../rails/rail-types'
import { reasonCodeSchema } from '../rails/reason-codes'

/** Payment lifecycle states (src/payments/README.md). */
export const PaymentStatus = {
  Created: 'created',
  Rejected: 'rejected',
  Submitted: 'submitted',
  Settled: 'settled',
  Failed: 'failed',
  Returned: 'returned',
  Resolved: 'resolved',
} as const
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus]

/** The payment event types: every state change and every rail message. */
export const PaymentEventType = {
  Created: 'created',
  Submitted: 'submitted',
  Accepted: 'accepted',
  Settled: 'settled',
  Rejected: 'rejected',
  Failed: 'failed',
  Returned: 'returned',
  Resolved: 'resolved',
} as const
export type PaymentEventType = (typeof PaymentEventType)[keyof typeof PaymentEventType]

/** A payment instruction and where it stands. */
export const paymentSchema = z.object({
  id: paymentIdSchema,
  rail: z.enum(RailName),
  status: z.enum(PaymentStatus),
  amount: positiveMinorUnitsSchema,
  currency: currencySchema,
  debtor: partySchema,
  creditor: partySchema,
  remittanceText: z.string(),
  resendsPaymentId: paymentIdSchema.optional(),
  createdAt: z.iso.datetime(),
  /** When the rail confirmed the payment. Absent until it settles. */
  settledAt: z.iso.datetime().optional(),
})
export type Payment = z.infer<typeof paymentSchema>

/** One state change or rail message of a payment. */
export const paymentEventSchema = z.object({
  id: railEventIdSchema,
  type: z.enum(PaymentEventType),
  reasonCode: reasonCodeSchema.optional(),
  occurredAt: z.iso.datetime(),
})
export type PaymentEvent = z.infer<typeof paymentEventSchema>
