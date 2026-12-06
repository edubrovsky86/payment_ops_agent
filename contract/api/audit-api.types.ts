import { z } from 'zod'

import { isoDateSchema } from './api-fields.types'
import { AuditDecision, FixAction } from '../cases/case-enums.consts'
import { caseIdSchema } from '../ids/entity-ids.types'

/** Query of `GET /api/audit`. `page` counts from 1. */
export const auditQuerySchema = z.object({
  decision: z.enum(AuditDecision).optional(),
  action: z.enum(FixAction).optional(),
  page: z.coerce.number().int().positive().optional(),
})
export type AuditQuery = z.infer<typeof auditQuerySchema>

/** One audit entry: a gateway decision, allowed or blocked, or a case event such as `case_opened`. */
export const auditRowSchema = z.object({
  id: z.string().min(1),
  at: isoDateSchema,
  caseId: caseIdSchema.nullable(),
  /** The payment the case is about, as the queue names it (`PAY-…`). Null for entries without a case. */
  paymentReference: z.string().nullable(),
  /** Who acted: a person's name, `rules`, `system`, or a case processor. */
  actor: z.string().min(1),
  /** Reference shown next to the decision, for example a ledger transaction id. */
  reference: z.string().nullable(),
  /** What happened, for example `case_opened` or a gateway check. */
  event: z.string().min(1),
  /** The fix the entry is about. Null for events that are not about a fix. */
  action: z.enum(FixAction).nullable(),
  decision: z.enum(AuditDecision),
  reason: z.string().min(1),
})
export type AuditRow = z.infer<typeof auditRowSchema>

/** Response of `GET /api/audit`: one page of the entries that match, newest first, and how many match in all. */
export const auditResponseSchema = z.object({
  rows: z.array(auditRowSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
})
export type AuditResponse = z.infer<typeof auditResponseSchema>
