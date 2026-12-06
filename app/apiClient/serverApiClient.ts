import { headers } from 'next/headers'
import { cache } from 'react'

import type { CaseDetail } from '../../contract/api/caseDetailApi.types'
import type { CaseListResponse } from '../../contract/api/caseListApi.types'
import type { CaseStatus } from '../../contract/cases/case.enums'
import type { Session } from '../../contract/auth/session.types'
import type { CaseId } from '../../contract/ids/entityIds.types'
import type { TransactionsResponse } from '../../contract/api/ledgerApi.types'
import { internalApiBaseUrl, loadEnv } from '../../src/config/env'
import { createApiClient, type ApiClient } from './apiClient/apiClient'

/**
 * The client for Server Components. It calls `/api` of this same process (the Express server serves Next.js)
 * and forwards the request's session cookie, so the call is authenticated as the signed-in user.
 * @returns the client
 */
export async function getServerApiClient(): Promise<ApiClient> {
  const cookie = (await headers()).get('cookie') ?? undefined

  return createApiClient({
    fetch: (url, init) => fetch(url, init),
    baseUrl: internalApiBaseUrl(loadEnv()),
    ...(cookie === undefined ? {} : { cookie }),
  })
}

/** The signed-in session, fetched once per request however many Server Components ask for it. */
export const getCurrentSession = cache(async (): Promise<Session> => (await getServerApiClient()).getSession())

/**
 * The first page of one tab of the case queue, read once per request: the case page shows it beside the case and
 * picks the next case from it.
 */
export const getCaseQueue = cache(async (status: CaseStatus): Promise<CaseListResponse> =>
  (await getServerApiClient()).listCases({ status }),
)

/** One case, fetched once per request: the page's metadata and its content share the call. */
export const getCaseDetail = cache(async (id: CaseId): Promise<CaseDetail> => (await getServerApiClient()).getCase(id))

/**
 * A case's ledger transactions, fetched once per request. The case page starts it with the case read (see
 * `preloadCaseTransactions`), so the two load in parallel.
 */
export const getCaseTransactions = cache(async (id: CaseId): Promise<TransactionsResponse> =>
  (await getServerApiClient()).getTransactions({ caseId: id }),
)

/**
 * Starts `getCaseTransactions` without waiting for it. Its failure is left to the section that reads it, so the
 * early start can never become an unhandled rejection.
 * @param id - the case
 */
export function preloadCaseTransactions(id: CaseId): void {
  getCaseTransactions(id).catch(() => undefined)
}
