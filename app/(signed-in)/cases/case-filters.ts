import {
  caseListQuerySchema,
  type CaseListQuery,
  type CaseListResponse,
  type CaseSummary,
} from '../../../contract/api/case-list-api.types'
import { CaseStatus } from '../../../contract/cases/case-enums.consts'
import { formatMoney } from '../../../contract/money/money'
import { CASE_STATUS_LABEL, REASON_LABEL } from '../../components/labels/case-labels'
import { formatAge } from '../../components/labels/format-time'
import { listHref, parseSearchFilters, type SearchParams } from '../../components/lists/search-filters'

export type { SearchParams }

/** The queue's tabs, in order. New and processing cases are with the machine and pass quickly, so they have none. */
export const QUEUE_TABS: readonly CaseStatus[] = [
  CaseStatus.NeedsReview,
  CaseStatus.Escalated,
  CaseStatus.AwaitingInfo,
  CaseStatus.Closed,
]

/** One tab of the queue: its label with the count, where it goes, and whether it is the one shown. */
export interface QueueTab {
  readonly status: CaseStatus
  readonly label: string
  readonly href: string
  readonly current: boolean
}

/** One row of the queue beside a case. */
export interface QueueRow {
  readonly id: CaseSummary['id']
  readonly href: string
  readonly reference: string
  readonly amount: string
  readonly detail: string
  readonly current: boolean
}

/**
 * Reads the case queue filters from the page's query string. Unknown or invalid values mean no filter. Without a
 * status the queue shows the cases that need review.
 * @param searchParams - the page's search params
 * @returns the filters, validated with the API's own query schema
 */
export function parseCaseFilters(searchParams: SearchParams): CaseListQuery & { readonly status: CaseStatus } {
  const filters = parseSearchFilters(caseListQuerySchema, searchParams)

  return { ...filters, status: filters.status ?? CaseStatus.NeedsReview }
}

/**
 * The queue page for these filters with some of them changed. Changing anything but the page goes back to page 1.
 * @param filters - the filters shown now
 * @param change - what to change
 * @returns a `/cases?…` link
 */
export function queueHref(filters: CaseListQuery, change: Partial<CaseListQuery>): string {
  const next: CaseListQuery = { ...filters, ...(change.page === undefined ? { page: undefined } : {}), ...change }

  return listHref('/cases', next)
}

/**
 * The link to a case that keeps the queue it was opened from, so the list beside it shows the same tab.
 * @param caseId - the case
 * @param status - the queue's tab
 * @returns a `/cases/<id>?status=…` link
 */
export function caseHref(caseId: CaseSummary['id'], status: CaseStatus): string {
  return listHref(`/cases/${encodeURIComponent(caseId)}`, { status })
}

/**
 * The queue's tabs with their counts.
 * @param filters - the filters shown now
 * @param counts - how many cases are in each status
 * @returns one tab per status in `QUEUE_TABS`
 */
export function queueTabs(filters: CaseListQuery, counts: CaseListResponse['statusCounts']): readonly QueueTab[] {
  return QUEUE_TABS.map((status) => ({
    status,
    label: `${CASE_STATUS_LABEL[status]} ${counts[status]}`,
    href: queueHref(filters, { status }),
    current: filters.status === status,
  }))
}

/**
 * The rows of the queue beside a case: the reference, the amount, and the reason in words with the case's age.
 * @param list - the page of the queue
 * @param status - the queue's tab, kept in each link
 * @param currentId - the case on screen, marked current
 * @param now - the current time, passed in so the rows stay pure
 * @returns one row per case
 */
export function queueRows(
  list: { readonly cases: readonly CaseSummary[]; readonly status: CaseStatus; readonly currentId: string | null },
  now: Date,
): readonly QueueRow[] {
  return list.cases.map((summary) => ({
    id: summary.id,
    href: caseHref(summary.id, list.status),
    reference: summary.reference,
    amount: formatMoney({ amount: summary.amount, currency: summary.currency }),
    detail: `${summary.reasonCode ? REASON_LABEL[summary.reasonCode] : 'No reason code'}, ${formatAge(summary.createdAt, now)} ago`,
    current: summary.id === list.currentId,
  }))
}

/**
 * The case to go to after deciding this one: the first other case in the queue.
 * @param cases - the page of the queue
 * @param currentId - the case on screen
 * @returns the next case, or undefined when the queue holds no other
 */
export function nextCase(cases: readonly CaseSummary[], currentId: string): CaseSummary | undefined {
  return cases.find((summary) => summary.id !== currentId)
}
