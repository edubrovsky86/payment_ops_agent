import { z } from 'zod'

import { PaymentStatus } from './paymentStatus'
import { RailName } from '../rails/railName'
import { paymentIdSchema, railEventIdSchema } from '../types/entityIds'
import { currencySchema } from '../money/currency'
import { positiveMinorUnitsSchema } from '../money/minorUnits'
import { partySchema } from '../rails/party'
import { reasonCodeSchema } from '../rails/reasonCodes'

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
