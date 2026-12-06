'use client'

import { createContext, useState, type ReactNode } from 'react'

import type { ApiClient } from './api-client/api-client'
import { createBrowserApiClient } from './browser-api-client'

/** Holds the client that client components use. `null` outside the provider. */
export const ApiClientContext = createContext<ApiClient | null>(null)

/** Provides the API client to client components: real `fetch` against the same origin. */
export function ApiClientProvider({ children }: { children: ReactNode }) {
  const [client] = useState(createBrowserApiClient)

  return <ApiClientContext value={client}>{children}</ApiClientContext>
}
