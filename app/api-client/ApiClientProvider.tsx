'use client'

import { createContext, useState, type ReactNode } from 'react'

import type { ApiClient } from './apiClient'
import { createFixtureApiClient } from './fixtureApiClient'

/** Holds the client that client components use. `null` outside the provider. */
export const ApiClientContext = createContext<ApiClient | null>(null)

/** Provides the API client to client components. Fixture-backed until the views are wired (T4.1). */
export function ApiClientProvider({ children }: { children: ReactNode }) {
  const [client] = useState(() => createFixtureApiClient())
  return <ApiClientContext value={client}>{children}</ApiClientContext>
}
