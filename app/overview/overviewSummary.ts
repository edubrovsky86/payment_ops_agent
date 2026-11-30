import { CaseStatus } from '../../contract/cases/caseStatus'
import { Role } from '../../contract/auth/role'
import { type OverviewResponse } from '../../contract/api'

/** Statuses of a case that is not finished: its money may still sit in suspense. */
const OPEN_STATUSES: readonly CaseStatus[] = [
  CaseStatus.New,
  CaseStatus.Processing,
  CaseStatus.NeedsReview,
  CaseStatus.AwaitingInfo,
  CaseStatus.Escalated,
]

/** What suspense says about the cases: zero when every case is closed (docs/domain.md). */
export type SuspenseSummary =
  | { readonly type: 'suspenseCleared' }
  | { readonly type: 'suspenseEmptyCasesOpen'; readonly openCases: number }
  | { readonly type: 'suspenseHeld'; readonly openCases: number }
  | { readonly type: 'suspenseUnexplained' }

/**
 * Compares the suspense balances with the cases that can still hold money. A role that cannot see compliance
 * cases cannot tell whether they hold the money, so it is not called unexplained while some exist.
 * @param overview - the overview from the API
 * @param role - the signed-in role
 * @returns the summary the indicator shows
 */
export function summarizeSuspense(overview: OverviewResponse, role: Role): SuspenseSummary {
  const openCases = countOpenCases(overview)
  const suspenseIsZero = overview.suspense.every((entry) => entry.balance === 0n)

  if (suspenseIsZero)
    return openCases === 0 ? { type: 'suspenseCleared' } : { type: 'suspenseEmptyCasesOpen', openCases }

  const hiddenCases = hiddenComplianceCases(overview, role)

  if (openCases === 0 && hiddenCases === 0) return { type: 'suspenseUnexplained' }

  return { type: 'suspenseHeld', openCases }
}

/**
 * How many compliance cases the role may not see.
 * @param overview - the overview from the API
 * @param role - the signed-in role
 * @returns the count for `ops`, zero for `compliance`
 */
export function hiddenComplianceCases(overview: OverviewResponse, role: Role): number {
  return role === Role.Ops ? overview.complianceCaseCount : 0
}

function countOpenCases(overview: OverviewResponse): number {
  return OPEN_STATUSES.reduce((total, status) => total + (overview.caseCounts[status] ?? 0), 0)
}
