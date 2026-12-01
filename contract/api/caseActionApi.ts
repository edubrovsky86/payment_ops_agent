import { z } from 'zod'

import { idempotencyKeySchema } from './apiFields'
import { caseDetailSchema } from './caseDetailApi'
import { proposalSchema } from '../gateway/proposal'
import { proposalIdSchema } from '../ids/entityIds'
import type { CaseDetail } from './caseDetailApi'

/** Longest customer reply accepted. The reply reaches the agent prompt, so the cap limits what an injection can carry. */
export const MAX_CUSTOMER_REPLY_LENGTH = 1_000

/**
 * Error code of a 409 on approve or reject when the proposal the reviewer saw is no longer open: an edit superseded
 * it or it was decided. The UI offers to show the current proposal.
 */
export const PROPOSAL_CHANGED_ERROR_CODE = 'proposal_changed'

/** Longest reviewer note accepted. It is stored with the decision and shown in the audit trail. */
export const MAX_REVIEW_NOTE_LENGTH = 1_000

/**
 * Body of `POST /api/cases/:id/approve`. `proposalId` is the proposal the reviewer saw: only that one is approved,
 * and a proposal that changed meanwhile is a 409. The optional note is stored with the approval.
 */
export const approveRequestSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  proposalId: proposalIdSchema,
  note: z.string().trim().max(MAX_REVIEW_NOTE_LENGTH).optional(),
})
export type ApproveRequest = z.infer<typeof approveRequestSchema>

/** Body of `POST /api/cases/:id/reject`: the proposal the reviewer saw, as for an approval, and a required note. */
export const rejectRequestSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  proposalId: proposalIdSchema,
  note: z.string().trim().min(1).max(MAX_REVIEW_NOTE_LENGTH),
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
