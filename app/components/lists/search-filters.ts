import { z } from 'zod'

/** Query parameters of a Next.js page. */
export type SearchParams = Record<string, string | string[] | undefined>

/**
 * Reads a list page's filters from its query string. Unknown or invalid values mean no filter.
 * @param schema - the API's own query schema for the list
 * @param searchParams - the page's search params
 * @returns the filters, validated with the schema
 */
export function parseSearchFilters<S extends z.ZodType>(
  schema: S,
  searchParams: SearchParams,
): z.output<S> | Record<string, never> {
  const candidate: Record<string, string> = {}

  for (const [key, value] of Object.entries(searchParams)) {
    const first = Array.isArray(value) ? value[0] : value

    if (first) candidate[key] = first
  }

  const parsed = schema.safeParse(candidate)

  return parsed.success ? parsed.data : {}
}

/**
 * A list page's link with these filters in its query string, leaving out the ones not set.
 * @param path - the page, for example `/cases`
 * @param query - the filters
 * @returns for example `/cases?status=closed&page=2`
 */
export function listHref(path: string, query: Readonly<Record<string, string | number | undefined>>): string {
  const params = new URLSearchParams()

  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value))
  }
  const text = params.toString()

  return text ? `${path}?${text}` : path
}

/**
 * Which items of all the matches a page shows, for "Showing 51–100 of 107".
 * @param list - the page (from 1), its size and the total
 * @returns the first and last position shown, counting from 1 (both 0 when the page holds nothing)
 */
export function pageRange(list: { readonly page: number; readonly pageSize: number; readonly total: number }): {
  readonly first: number
  readonly last: number
} {
  const first = (list.page - 1) * list.pageSize + 1

  if (list.total === 0 || first > list.total) return { first: 0, last: 0 }

  return { first, last: Math.min(list.total, first + list.pageSize - 1) }
}

/**
 * The last page that holds anything, so a page past the end can link back to it.
 * @param list - the page size and the total
 * @returns the last page, at least 1
 */
export function lastPage(list: { readonly pageSize: number; readonly total: number }): number {
  return Math.max(1, Math.ceil(list.total / list.pageSize))
}

/** A page number from a query string: a whole number from 1. */
const pageQuerySchema = z.object({ page: z.coerce.number().int().positive() })

/**
 * Reads the page of a list from a page's query string.
 * @param searchParams - the page's search params
 * @returns the page, or 1 when it is missing or not a page number
 */
export function parsePage(searchParams: SearchParams): number {
  const parsed = parseSearchFilters(pageQuerySchema, searchParams)

  return 'page' in parsed ? parsed.page : 1
}
