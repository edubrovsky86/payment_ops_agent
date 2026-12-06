'use client'

import { useContext } from 'react'

import type { ApiClient } from './apiClient/apiClient'
import { ApiClientContext } from './ApiClientProvider'

/** Returns the API client from the provider. */
export function useApiClient(): ApiClient {
  const client = useContext(ApiClientContext)

  if (!client) throw new Error('useApiClient needs an ApiClientProvider above it')

  return client
}
