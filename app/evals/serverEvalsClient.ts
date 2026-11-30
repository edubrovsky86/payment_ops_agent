import { headers } from 'next/headers'

import { createEvalsClient, type EvalsClient } from './evalsClient'

/**
 * The evals client for Server Components. It forwards the request's session cookie and calls the same server the
 * page was served from.
 * @returns the client
 */
export async function getServerEvalsClient(): Promise<EvalsClient> {
  const incoming = await headers()
  const host = incoming.get('host') ?? 'localhost'
  const protocol = incoming.get('x-forwarded-proto') ?? 'http'
  const cookie = incoming.get('cookie') ?? undefined
  return createEvalsClient({
    fetch: (url, init) => fetch(url, init),
    baseUrl: `${protocol}://${host}`,
    ...(cookie === undefined ? {} : { cookie }),
  })
}
