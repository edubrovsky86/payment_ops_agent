import { z } from 'zod'

/** Body of every error response. */
export const errorBodySchema = z.object({
  error: z.object({ code: z.string().min(1), message: z.string() }),
})
export type ErrorBody = z.infer<typeof errorBodySchema>
