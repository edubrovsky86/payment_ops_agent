import { createApiClient, type ApiClient } from './apiClient'
import { fixtureFetch } from './fixtureFetch'

/**
 * A client backed by fixtures. The UI uses it until T4.1 wires the real routes; tests use it too.
 * @param cookie - optional cookie header to forward, as on the server
 * @returns the client
 */
export function createFixtureApiClient(cookie?: string): ApiClient {
  return createApiClient({ fetch: fixtureFetch, baseUrl: '', ...(cookie === undefined ? {} : { cookie }) })
}
