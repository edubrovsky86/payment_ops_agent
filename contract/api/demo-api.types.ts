import { z } from 'zod'

const MAX_BATCH_ID_LENGTH = 64
/** Letters, digits, `_` and `-`, so a batch id is safe in an idempotency key. */
const BATCH_ID_CHARACTERS = /^[A-Za-z0-9_-]+$/

/** Body of `POST /api/demo/batch`. The client may send a `batchId` so a retry of one click creates the payments once. */
export const loadDemoBatchRequestSchema = z.object({
  batchId: z.string().min(1).max(MAX_BATCH_ID_LENGTH).regex(BATCH_ID_CHARACTERS).optional(),
})
export type LoadDemoBatchRequest = z.infer<typeof loadDemoBatchRequestSchema>

/**
 * Response of `POST /api/demo/batch`: the batch id (the one sent, or one made by the server) and how many payments
 * this call created (fewer than the batch size when it replays a batch). A refusal (too many open cases) is an error
 * body with status 409.
 */
export const loadDemoBatchResponseSchema = z.object({
  batchId: z.string().min(1),
  paymentsCreated: z.number().int().nonnegative(),
})
export type LoadDemoBatchResponse = z.infer<typeof loadDemoBatchResponseSchema>
