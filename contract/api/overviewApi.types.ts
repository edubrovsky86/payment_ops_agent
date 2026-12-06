import { z } from 'zod'

import { CaseStatus } from '../cases/caseEnums.consts'
import { currencySchema } from '../money/currency'
import { minorUnitsSchema } from '../money/minorUnits'
import { RailName } from '../rails/railTypes'

/** Response of `GET /api/overview`. */
export const overviewResponseSchema = z.object({
  suspense: z.array(z.object({ rail: z.enum(RailName), currency: currencySchema, balance: minorUnitsSchema })),
  caseCounts: z.record(z.enum(CaseStatus), z.number().int().nonnegative()),
  complianceCaseCount: z.number().int().nonnegative(),
})
export type OverviewResponse = z.infer<typeof overviewResponseSchema>
