import { auditQuerySchema, type AuditQuery } from '../../src/api-contract'
import { parseSearchFilters, type SearchParams } from '../components/searchFilters'

/**
 * Reads the audit log filters from the page's query string. Unknown or invalid values mean no filter.
 * @param searchParams - the page's search params
 * @returns the filters, validated with the API's own query schema
 */
export function parseAuditFilters(searchParams: SearchParams): AuditQuery {
  return parseSearchFilters(auditQuerySchema, searchParams)
}
