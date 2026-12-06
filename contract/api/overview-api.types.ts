import { z } from 'zod'

import { CaseStatus } from '../cases/case-enums.consts'
import { currencySchema } from '../money/currency'
import { minorUnitsSchema } from '../money/minor-units'
import { RailName } from '../rails/rail-types'

/** Response of `GET /api/overview`. */
export const overviewResponseSchema = z.object({
  suspense: z.array(z.object({ rail: z.enum(RailName), currency: currencySchema, balance: minorUnitsSchema })),
  caseCounts: z.record(z.enum(CaseStatus), z.number().int().nonnegative()),
  complianceCaseCount: z.number().int().nonnegative(),
})
export type OverviewResponse = z.infer<typeof overviewResponseSchema>
