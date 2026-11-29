import { caseListQuerySchema, type CaseListQuery } from '../../src/types'

/** Query parameters of a Next.js page. */
export type SearchParams = Record<string, string | string[] | undefined>

/**
 * Reads the case queue filters from the page's query string. Unknown or invalid values mean no filter.
 * @param searchParams - the page's search params
 * @returns the filters, validated with the API's own query schema
 */
export function parseCaseFilters(searchParams: SearchParams): CaseListQuery {
  const candidate: Record<string, string> = {}
  for (const [key, value] of Object.entries(searchParams)) {
    const first = Array.isArray(value) ? value[0] : value
    if (first) candidate[key] = first
  }
  const parsed = caseListQuerySchema.safeParse(candidate)
  return parsed.success ? parsed.data : {}
}
