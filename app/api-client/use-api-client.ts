'use client'

import { useContext } from 'react'

import type { ApiClient } from './api-client/api-client'
import { ApiClientContext } from './api-client-provider'

/** Returns the API client from the provider. */
export function useApiClient(): ApiClient {
  const client = useContext(ApiClientContext)

  if (!client) throw new Error('useApiClient needs an ApiClientProvider above it')

  return client
}
