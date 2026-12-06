import { createApiClient, type ApiClient } from './api-client/api-client'

/**
 * The client for the browser: real `fetch` against the same origin, so the session cookie goes along.
 * @returns the client
 */
export function createBrowserApiClient(): ApiClient {
  return createApiClient({ fetch: (url, init) => fetch(url, init), baseUrl: '' })
}
