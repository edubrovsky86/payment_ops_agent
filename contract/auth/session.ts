import { z } from 'zod'

/** Longest display name the login accepts; the login form limits its input to it too. */
export const MAX_DISPLAY_NAME_LENGTH = 60

/** Roles of the mock login. */
export const Role = {
  Ops: 'ops',
  Compliance: 'compliance',
} as const
export type Role = (typeof Role)[keyof typeof Role]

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
