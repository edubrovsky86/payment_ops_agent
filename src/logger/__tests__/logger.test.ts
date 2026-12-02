import { describe, expect, it } from 'vitest'

import { childLogger, createLogger } from '../logger'

describe('logger', () => {
  it('uses the given level', () => {
    expect(createLogger('warn').level).toBe('warn')
  })

  it('adds bindings to a child logger', () => {
    const child = childLogger(createLogger('silent'), { requestId: 'abc' })

    expect(child.bindings()).toStrictEqual({ requestId: 'abc' })
  })
})
