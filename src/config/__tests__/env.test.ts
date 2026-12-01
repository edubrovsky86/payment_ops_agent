import { describe, expect, it } from 'vitest'

import { internalApiBaseUrl, loadEnv } from '../env'

const valid = { DATABASE_URL: 'postgres://x', SESSION_SECRET: 's'.repeat(32) }

describe('loadEnv', () => {
  it('applies defaults', () => {
    expect(loadEnv(valid)).toStrictEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      LOG_LEVEL: 'info',
      DATABASE_URL: 'postgres://x',
      DB_POOL_MAX: 10,
      LLM_AGENT_MODEL: 'claude-haiku-5-5',
      LLM_EVAL_MODEL: 'claude-haiku-5-5',
      SESSION_SECRET: 's'.repeat(32),
      DEMO_RESET_ALLOWED: false,
    })
  })

  it('parses DEMO_RESET_ALLOWED and PORT', () => {
    const env = loadEnv({ ...valid, DEMO_RESET_ALLOWED: 'true', PORT: '8080' })

    expect({ reset: env.DEMO_RESET_ALLOWED, port: env.PORT }).toStrictEqual({ reset: true, port: 8080 })
  })

  it('parses DB_POOL_MAX and PROCESSOR_HEALTH_PORT', () => {
    const env = loadEnv({ ...valid, DB_POOL_MAX: '5', PROCESSOR_HEALTH_PORT: '9090' })

    expect({ pool: env.DB_POOL_MAX, health: env.PROCESSOR_HEALTH_PORT }).toStrictEqual({ pool: 5, health: 9090 })
  })

  it('fails fast on a missing database url', () => {
    expect(() => loadEnv({ SESSION_SECRET: 's'.repeat(32) })).toThrow(/DATABASE_URL/)
  })

  it('rejects a short session secret', () => {
    expect(() => loadEnv({ ...valid, SESSION_SECRET: 'short' })).toThrow(/SESSION_SECRET/)
  })
})

describe('internalApiBaseUrl', () => {
  it('points at the loopback address and the configured port', () => {
    expect(internalApiBaseUrl(loadEnv({ ...valid, PORT: '4100' }))).toBe('http://127.0.0.1:4100')
  })
})
