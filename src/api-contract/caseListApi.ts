import { z } from 'zod'

import { isoDateSchema } from './apiFields'
import { CaseRoute } from '../types/caseRoute'
import { CaseStatus } from '../types/caseStatus'
import { caseIdSchema, paymentIdSchema } from '../types/entityIds'
import { currencySchema } from '../types/currency'
import { positiveMinorUnitsSchema } from '../types/minorUnits'
import { RailName } from '../types/railName'
import { reasonCodeSchema } from '../rails/reasonCodes'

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

/** Query of `GET /api/cases`. */
export const caseListQuerySchema = z.object({
  status: z.enum(CaseStatus).optional(),
  rail: z.enum(RailName).optional(),
  route: z.enum(CaseRoute).optional(),
})
export type CaseListQuery = z.infer<typeof caseListQuerySchema>

/** Response of `GET /api/cases`. `ops` gets a count of compliance cases instead of the rows. */
export const caseListResponseSchema = z.object({
  cases: z.array(caseSummarySchema),
  hiddenComplianceCount: z.number().int().nonnegative(),
})
export type CaseListResponse = z.infer<typeof caseListResponseSchema>
