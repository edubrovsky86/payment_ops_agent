import { headers } from 'next/headers'

import type { ApiClient } from './apiClient'
import { createFixtureApiClient } from './fixtureApiClient'

/**
 * The client for Server Components. It forwards the request's session cookie, so a real `/api` call is
 * authenticated as the signed-in user. It answers from fixtures until the views are wired (T4.1).
 * @returns the client
 */
export async function getServerApiClient(): Promise<ApiClient> {
  const cookie = (await headers()).get('cookie') ?? undefined
  return createFixtureApiClient(cookie)
}
