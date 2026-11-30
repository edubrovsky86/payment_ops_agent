import { z } from 'zod'

import { CaseStatus } from './caseStatus'
import { currencySchema } from './currency'
import { minorUnitsSchema } from './minorUnits'
import { RailName } from './railName'

/** Response of `GET /api/overview`. */
export const overviewResponseSchema = z.object({
  suspense: z.array(z.object({ rail: z.enum(RailName), currency: currencySchema, balance: minorUnitsSchema })),
  caseCounts: z.record(z.enum(CaseStatus), z.number().int().nonnegative()),
  complianceCaseCount: z.number().int().nonnegative(),
})
export type OverviewResponse = z.infer<typeof overviewResponseSchema>
