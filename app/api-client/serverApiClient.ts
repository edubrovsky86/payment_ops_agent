import { headers } from 'next/headers'

import { internalApiBaseUrl, loadEnv } from '../../src/config/env'
import { createApiClient, type ApiClient } from './apiClient'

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
