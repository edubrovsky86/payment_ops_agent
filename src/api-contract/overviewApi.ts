import { z } from 'zod'

import { CaseStatus } from '../types/caseStatus'
import { currencySchema } from '../types/currency'
import { minorUnitsSchema } from '../types/minorUnits'
import { RailName } from '../types/railName'

/** Response of `GET /api/overview`. */
export const overviewResponseSchema = z.object({
  suspense: z.array(z.object({ rail: z.enum(RailName), currency: currencySchema, balance: minorUnitsSchema })),
  caseCounts: z.record(z.enum(CaseStatus), z.number().int().nonnegative()),
  complianceCaseCount: z.number().int().nonnegative(),
})
export type OverviewResponse = z.infer<typeof overviewResponseSchema>
