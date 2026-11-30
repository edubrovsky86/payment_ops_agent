import { z } from 'zod'

import { Role } from '../types/role'

const MAX_DISPLAY_NAME_LENGTH = 60

/** Body of `POST /api/session` (mock login). */
export const loginRequestSchema = z.object({
  role: z.enum(Role),
  displayName: z.string().trim().min(1).max(MAX_DISPLAY_NAME_LENGTH),
})
export type LoginRequest = z.infer<typeof loginRequestSchema>

/** The signed-in user. Response of `GET /api/session` and `POST /api/session`. */
export const sessionSchema = z.object({
  role: z.enum(Role),
  displayName: z.string().min(1).max(MAX_DISPLAY_NAME_LENGTH),
})
export type Session = z.infer<typeof sessionSchema>
