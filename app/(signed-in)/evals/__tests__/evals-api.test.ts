import { describe, expect, it } from 'vitest'

import { evalRunSchema } from '../../../../contract/api/eval-api'
import { ApiError } from '../../../api-client/api.errors'
import { evalRunFixture } from '../../../../contract/api/__tests__/eval-run-fixture'
import { createApiClient } from '../../../api-client/api-client/api-client'

import type { FetchLike } from '../../../api-client/api-client/api-client'

interface Call {
  readonly url: string
  readonly method: string | undefined
  readonly cookie: string | null
  readonly body: unknown
}

function mockFetch(status: number, body: unknown): { fetch: FetchLike; calls: Call[] } {
  const calls: Call[] = []

  const fetch: FetchLike = (url, init) => {
    const headers = new Headers(init.headers)
    const sent: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined

    calls.push({ url, method: init.method, cookie: headers.get('cookie'), body: sent })

    return Promise.resolve(Response.json(body, { status }))
  }

  return { fetch, calls }
}

const encodedRun = (): unknown => JSON.parse(JSON.stringify(evalRunFixture()))

describe('createApiClient evals calls', () => {
  describe('getEvals', () => {
    it('reads /api/evals with the forwarded cookie and parses the runs', async () => {
      const { fetch, calls } = mockFetch(200, {
        latestRun: encodedRun(),
        injectedRun: null,
        realRun: null,
        hardRun: encodedRun(),
        realHardRun: null,
      })

      const evals = await createApiClient({ fetch, baseUrl: 'http://app', cookie: 'session=abc' }).getEvals()

      expect({ calls, run: evals.latestRun }).toStrictEqual({
        calls: [{ url: 'http://app/api/evals', method: 'GET', cookie: 'session=abc', body: undefined }],
        run: evalRunSchema.parse(encodedRun()),
      })
    })

    it('rejects a body that does not match the schema', async () => {
      const { fetch } = mockFetch(200, { latestRun: { ranAt: 'yesterday' } })

      await expect(createApiClient({ fetch, baseUrl: '' }).getEvals()).rejects.toThrow()
    })

    it('throws an ApiError with the code of the error body', async () => {
      const { fetch } = mockFetch(401, { error: { code: 'unauthorized', message: 'Authentication required' } })

      await expect(createApiClient({ fetch, baseUrl: '' }).getEvals()).rejects.toStrictEqual(
        new ApiError(401, 'unauthorized', 'Authentication required'),
      )
    })

    it('throws an ApiError with an unknown code when the body is not an error body', async () => {
      const { fetch } = mockFetch(502, 'bad gateway')

      await expect(createApiClient({ fetch, baseUrl: '' }).getEvals()).rejects.toMatchObject({
        status: 502,
        code: 'unknown_error',
      })
    })
  })

  describe('runEvals', () => {
    it('posts the scenario and parses the run', async () => {
      const { fetch, calls } = mockFetch(201, encodedRun())

      const run = await createApiClient({ fetch, baseUrl: '' }).runEvals({ scenario: 'mock-competent' })

      expect({ calls, scenario: run.scenario }).toStrictEqual({
        calls: [{ url: '/api/evals/run', method: 'POST', cookie: null, body: { scenario: 'mock-competent' } }],
        scenario: 'mock-competent',
      })
    })
  })
})
