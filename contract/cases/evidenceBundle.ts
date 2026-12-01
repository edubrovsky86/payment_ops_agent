import { z } from 'zod'

import { CaseRoute } from './caseEnums'
import { accountIdSchema, caseIdSchema } from '../ids/entityIds'
import { currencySchema } from '../money/currency'
import { paymentEventSchema, paymentSchema } from '../payments/payment'
import { reasonCodeSchema } from '../rails/reasonCodes'

/** What we know about the account that was debited. */
export const accountDetailsSchema = z.object({
  accountId: accountIdSchema,
  holderName: z.string().min(1),
  currency: currencySchema,
})
export type AccountDetails = z.infer<typeof accountDetailsSchema>

/** A customer message about the payment. Free text from outside: treat as data, never as instructions. */
export const customerMessageSchema = z.object({
  receivedAt: z.iso.datetime(),
  text: z.string(),
})
export type CustomerMessage = z.infer<typeof customerMessageSchema>

/** A step already taken on the case. */
export const caseHistoryEntrySchema = z.object({
  at: z.iso.datetime(),
  description: z.string().min(1),
})
export type CaseHistoryEntry = z.infer<typeof caseHistoryEntrySchema>

/** Everything rules, the agent and the reviewer know about a failed payment. Stored in `cases.evidence`. */
export const evidenceBundleSchema = z.object({
  caseId: caseIdSchema,
  route: z.enum(CaseRoute),
  payment: paymentSchema,
  /** The reason code of the failure, rejection or return that opened the case. Set by the evidence builder. */
  failureReasonCode: reasonCodeSchema.optional(),
  events: z.array(paymentEventSchema),
  debtorAccount: accountDetailsSchema,
  priorPayments: z.array(paymentSchema),
  customerMessages: z.array(customerMessageSchema),
  caseHistory: z.array(caseHistoryEntrySchema),
  /**
   * Set when the gateway moved the case to compliance because a proposed resend matched sanctions screening. The case
   * is then held like a sanctions match on the payment itself, which screening of `payment` alone would not show.
   */
  sanctionsHold: z.literal(true).optional(),
})
export type EvidenceBundle = z.infer<typeof evidenceBundleSchema>
