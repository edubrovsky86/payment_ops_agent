import { z } from 'zod'

import { PaymentStatus } from './paymentStatus'
import { RailName } from '../rails/railName'
import { paymentIdSchema, railEventIdSchema } from './entityIds'
import { currencySchema } from '../money/currency'
import { positiveMinorUnitsSchema } from '../money/minorUnits'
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

const MAX_NETWORK_LENGTH = 32

/** A network is a short lower-case slug (`base`, `ethereum`), so it cannot carry personal data or instructions. */
const NETWORK_PATTERN = /^[a-z0-9_-]+$/

/** A debtor or creditor: a name and an IBAN or wallet address. */
export const partySchema = z.object({
  name: z.string().min(1),
  account: z.string().min(1),
  network: z.string().max(MAX_NETWORK_LENGTH).regex(NETWORK_PATTERN).optional(),
})
export type Party = z.infer<typeof partySchema>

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
