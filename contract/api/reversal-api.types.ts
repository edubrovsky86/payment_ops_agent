import { z } from 'zod'

import { idempotencyKeySchema, isoDateSchema } from './api-fields.types'
import { MAX_REVIEW_NOTE_LENGTH } from './case-action-api.types'
import { previewEntrySchema } from './ledger-api.types'
import { ApprovalDecision } from '../gateway/proposal.types'
import { LedgerReason, ReversalRequestStatus } from '../ledger/ledger-enums.consts'
import { caseIdSchema, reversalRequestIdSchema, transactionIdSchema } from '../ids/entity-ids.types'

/** Longest reason accepted for a reversal request. It is stored with the request and shown in the audit trail. */
export const MAX_REVERSAL_REASON_LENGTH = 1_000

/** Body of `POST /api/ledger/reversals`: reverse this funding posting (the only kind that is reversible), and why it was a mistake. */
export const requestReversalRequestSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  transactionId: transactionIdSchema,
  reason: z.string().trim().min(1).max(MAX_REVERSAL_REASON_LENGTH),
})
export type RequestReversalRequest = z.infer<typeof requestReversalRequestSchema>

/** Body of `POST /api/ledger/reversals/:id/approve`. The optional note is stored with the approval. */
export const approveReversalRequestSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  note: z.string().trim().max(MAX_REVIEW_NOTE_LENGTH).optional(),
})
export type ApproveReversalRequest = z.infer<typeof approveReversalRequestSchema>

/** Body of `POST /api/ledger/reversals/:id/reject`: a rejection says why. */
export const rejectReversalRequestSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  note: z.string().trim().min(1).max(MAX_REVIEW_NOTE_LENGTH),
})
export type RejectReversalRequest = z.infer<typeof rejectReversalRequestSchema>

/** One approver's decision on a reversal request. */
export const reversalDecisionViewSchema = z.object({
  reviewer: z.string().min(1),
  decision: z.enum(ApprovalDecision),
  note: z.string().nullable(),
  at: isoDateSchema,
})
export type ReversalDecisionView = z.infer<typeof reversalDecisionViewSchema>

/**
 * A request to reverse a posted transaction. `entries` are what the reversal posts (the original's, negated), so
 * approvers see exactly what will move.
 */
export const reversalRequestViewSchema = z.object({
  id: reversalRequestIdSchema,
  transactionId: transactionIdSchema,
  transactionReason: z.enum(LedgerReason),
  caseId: caseIdSchema.nullable(),
  requestedBy: z.string().min(1),
  reason: z.string().min(1),
  status: z.enum(ReversalRequestStatus),
  createdAt: isoDateSchema,
  entries: z.array(previewEntrySchema),
  approvalsRequired: z.number().int().positive(),
  decisions: z.array(reversalDecisionViewSchema),
  /** The reversing transaction, once posted. */
  reversalId: transactionIdSchema.nullable(),
})
export type ReversalRequestView = z.infer<typeof reversalRequestViewSchema>

/** Response of `GET /api/ledger/reversals`: the open requests, oldest first. */
export const reversalRequestsResponseSchema = z.object({ requests: z.array(reversalRequestViewSchema) })
export type ReversalRequestsResponse = z.infer<typeof reversalRequestsResponseSchema>
