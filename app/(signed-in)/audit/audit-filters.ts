import { auditQuerySchema, type AuditQuery } from '../../../contract/api/audit-api.types'
import { listHref, parseSearchFilters, type SearchParams } from '../../components/lists/search-filters'

/**
 * Reads the audit log filters from the page's query string. Unknown or invalid values mean no filter.
 * @param searchParams - the page's search params
 * @returns the filters, validated with the API's own query schema
 */
export function parseAuditFilters(searchParams: SearchParams): AuditQuery {
  return parseSearchFilters(auditQuerySchema, searchParams)
}

/**
 * The audit page for these filters on another page.
 * @param filters - the filters shown now
 * @param page - the page to link to, from 1
 * @returns an `/audit?…` link
 */
export function auditPageHref(filters: AuditQuery, page: number): string {
  return listHref('/audit', { ...filters, page })
}
