import { z } from 'zod'

import { idempotencyKeySchema } from './apiFields'
import { caseDetailSchema } from './caseDetailApi'
import { proposalSchema } from '../gateway/proposal'
import type { CaseDetail } from './caseDetailApi'

/** Longest customer reply accepted. The reply reaches the agent prompt, so the cap limits what an injection can carry. */
export const MAX_CUSTOMER_REPLY_LENGTH = 1_000

/** Body of `POST /api/cases/:id/approve`. */
export const approveRequestSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  note: z.string().optional(),
})
export type ApproveRequest = z.infer<typeof approveRequestSchema>

/** Body of `POST /api/cases/:id/reject`. A rejection needs a note. */
export const rejectRequestSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  note: z.string().trim().min(1),
})
export type RejectRequest = z.infer<typeof rejectRequestSchema>

/** Body of `POST /api/cases/:id/proposals`: a human edit of a proposal, or the fix for an escalated case. */
export const submitProposalRequestSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  proposal: proposalSchema,
})
export type SubmitProposalRequest = z.infer<typeof submitProposalRequestSchema>

/** Body of `POST /api/cases/:id/reply`: the customer's answer to a `request_info` (`awaiting_info` to `new`). */
export const customerReplyRequestSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  text: z.string().trim().min(1).max(MAX_CUSTOMER_REPLY_LENGTH),
})
export type CustomerReplyRequest = z.infer<typeof customerReplyRequestSchema>

/** Response of the reply: the case, back in `new`. */
export const customerReplyResponseSchema = caseDetailSchema
export type CustomerReplyResponse = CaseDetail

/** Response of `POST /api/cases/:id/proposals`: the case with the new `human` proposal, `needs_review`. */
export const submitProposalResponseSchema = caseDetailSchema
export type SubmitProposalResponse = CaseDetail
