import { z } from 'zod'

import { isoDateSchema } from './apiFields'
import { AuditDecision } from './auditDecision'
import { caseIdSchema } from './entityIds'
import { FixAction } from './fixAction'

/** Query of `GET /api/audit`. */
export const auditQuerySchema = z.object({
  decision: z.enum(AuditDecision).optional(),
  action: z.enum(FixAction).optional(),
})
export type AuditQuery = z.infer<typeof auditQuerySchema>

/** One gateway decision, allowed or blocked. */
export const auditRowSchema = z.object({
  id: z.string().min(1),
  at: isoDateSchema,
  caseId: caseIdSchema.nullable(),
  reference: z.string().nullable(),
  action: z.enum(FixAction),
  decision: z.enum(AuditDecision),
  reason: z.string().min(1),
})
export type AuditRow = z.infer<typeof auditRowSchema>

/** Response of `GET /api/audit`. */
export const auditResponseSchema = z.object({ rows: z.array(auditRowSchema) })
export type AuditResponse = z.infer<typeof auditResponseSchema>
