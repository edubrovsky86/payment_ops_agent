import { z } from 'zod'

/** Response of `POST /api/demo/batch`. A refusal (too many open cases) is an error body with status 409. */
export const loadDemoBatchResponseSchema = z.object({ paymentsCreated: z.number().int().nonnegative() })
export type LoadDemoBatchResponse = z.infer<typeof loadDemoBatchResponseSchema>
