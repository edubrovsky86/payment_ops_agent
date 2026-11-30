import type { z } from 'zod'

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
