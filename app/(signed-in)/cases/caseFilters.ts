import { caseListQuerySchema, type CaseListQuery } from '../../../contract/api'
import { parseSearchFilters, type SearchParams } from '../../components/searchFilters'

export type { SearchParams }

/**
 * Reads the case queue filters from the page's query string. Unknown or invalid values mean no filter.
 * @param searchParams - the page's search params
 * @returns the filters, validated with the API's own query schema
 */
export function parseCaseFilters(searchParams: SearchParams): CaseListQuery {
  return parseSearchFilters(caseListQuerySchema, searchParams)
}
