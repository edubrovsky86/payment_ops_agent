import { z } from 'zod'

import { isoDateSchema } from './apiFields'
import { AuditDecision } from '../cases/auditDecision'
import { caseIdSchema } from '../types/entityIds'
import { FixAction } from '../types/fixAction'

/** Query of `GET /api/audit`. */
export const auditQuerySchema = z.object({
  decision: z.enum(AuditDecision).optional(),
  action: z.enum(FixAction).optional(),
})
export type AuditQuery = z.infer<typeof auditQuerySchema>

/** One audit entry: a gateway decision, allowed or blocked, or a case event such as `case_opened`. */
export const auditRowSchema = z.object({
  id: z.string().min(1),
  at: isoDateSchema,
  caseId: caseIdSchema.nullable(),
  reference: z.string().nullable(),
  /** What happened, for example `case_opened` or a gateway check. */
  event: z.string().min(1),
  /** The fix the entry is about. Null for events that are not about a fix. */
  action: z.enum(FixAction).nullable(),
  decision: z.enum(AuditDecision),
  reason: z.string().min(1),
})
export type AuditRow = z.infer<typeof auditRowSchema>

/** Response of `GET /api/audit`. */
export const auditResponseSchema = z.object({ rows: z.array(auditRowSchema) })
export type AuditResponse = z.infer<typeof auditResponseSchema>
