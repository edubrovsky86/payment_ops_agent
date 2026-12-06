import { z } from 'zod'

import { isoDateSchema } from './api-fields.types'
import { CaseRoute, CaseStatus } from '../cases/case-enums.consts'
import { caseIdSchema, paymentIdSchema } from '../ids/entity-ids.types'
import { currencySchema } from '../money/currency'
import { positiveMinorUnitsSchema } from '../money/minor-units'
import { RailName } from '../rails/rail-types'
import { reasonCodeSchema } from '../rails/reason-codes'

/** Tags of `CaseListSort`: the order of the queue. Oldest first is the default, so the longest wait comes first. */
export const CaseListSort = { Oldest: 'oldest', Newest: 'newest' } as const

export type CaseListSort = (typeof CaseListSort)[keyof typeof CaseListSort]

/** One row of the case queue. */
export const caseSummarySchema = z.object({
  id: caseIdSchema,
  paymentId: paymentIdSchema,
  reference: z.string().min(1),
  rail: z.enum(RailName),
  amount: positiveMinorUnitsSchema,
  currency: currencySchema,
  reasonCode: reasonCodeSchema.nullable(),
  route: z.enum(CaseRoute),
  status: z.enum(CaseStatus),
  createdAt: isoDateSchema,
})
export type CaseSummary = z.infer<typeof caseSummarySchema>

/** Query of `GET /api/cases`. `page` counts from 1. */
export const caseListQuerySchema = z.object({
  status: z.enum(CaseStatus).optional(),
  rail: z.enum(RailName).optional(),
  route: z.enum(CaseRoute).optional(),
  sort: z.enum(CaseListSort).optional(),
  page: z.coerce.number().int().positive().optional(),
})
export type CaseListQuery = z.infer<typeof caseListQuerySchema>

/**
 * Response of `GET /api/cases`: one page of the cases that match, how many match in all, and how many there are in
 * each status with the same rail and route filters (the tabs). `ops` gets a count of compliance cases instead of the
 * rows.
 */
export const caseListResponseSchema = z.object({
  cases: z.array(caseSummarySchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  statusCounts: z.record(z.enum(CaseStatus), z.number().int().nonnegative()),
  hiddenComplianceCount: z.number().int().nonnegative(),
})
export type CaseListResponse = z.infer<typeof caseListResponseSchema>
