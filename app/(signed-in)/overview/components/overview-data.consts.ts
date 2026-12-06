import type { OverviewResponse } from '../../../../contract/api/overview-api.types'
import { CaseStatus } from '../../../../contract/cases/case-enums.consts'
import { Currency } from '../../../../contract/money/currency'
import { toMinorUnits } from '../../../../contract/money/minor-units'
import { RailName } from '../../../../contract/rails/rail-types'

/** Story fixture: an overview with money in suspense, open cases and compliance cases ops cannot see. */
export const OVERVIEW_WITH_OPEN_CASES: OverviewResponse = {
  suspense: [
    { rail: RailName.Sepa, currency: Currency.Eur, balance: toMinorUnits(29_031_600n) },
    { rail: RailName.Stablecoin, currency: Currency.Usdc, balance: toMinorUnits(22_200_000_000n) },
  ],
  caseCounts: {
    [CaseStatus.New]: 0,
    [CaseStatus.Processing]: 2,
    [CaseStatus.NeedsReview]: 4,
    [CaseStatus.AwaitingInfo]: 1,
    [CaseStatus.Escalated]: 13,
    [CaseStatus.Closed]: 1,
  },
  complianceCaseCount: 6,
}

/** Story fixture: the books as they should end, with suspense empty and every case closed. */
export const OVERVIEW_ALL_CLOSED: OverviewResponse = {
  suspense: [
    { rail: RailName.Sepa, currency: Currency.Eur, balance: toMinorUnits(0n) },
    { rail: RailName.Stablecoin, currency: Currency.Usdc, balance: toMinorUnits(0n) },
  ],
  caseCounts: {
    [CaseStatus.New]: 0,
    [CaseStatus.Processing]: 0,
    [CaseStatus.NeedsReview]: 0,
    [CaseStatus.AwaitingInfo]: 0,
    [CaseStatus.Escalated]: 0,
    [CaseStatus.Closed]: 24,
  },
  complianceCaseCount: 0,
}
