import { describe, expect, it } from 'vitest'

import { demoBatchReducer, IDLE_DEMO_BATCH } from '../demoBatchState'

describe('demoBatchReducer', () => {
  it('goes from idle through loading to loaded, and a new click can follow', () => {
    const result = { batchId: 'b1', paymentsCreated: 30 }
    const loading = demoBatchReducer(IDLE_DEMO_BATCH, { type: 'started' })
    const loaded = demoBatchReducer(loading, { type: 'succeeded', result })

    expect([loading, loaded, demoBatchReducer(loaded, { type: 'started' })]).toStrictEqual([
      { type: 'loading' },
      { type: 'loaded', result },
      { type: 'loading' },
    ])
  })

  it('keeps a refusal by the guard apart from a failure', () => {
    const loading = { type: 'loading' } as const

    expect([
      demoBatchReducer(loading, { type: 'refused', message: 'Too many open cases' }),
      demoBatchReducer(loading, { type: 'failed', message: 'Network error' }),
    ]).toStrictEqual([
      { type: 'refused', message: 'Too many open cases' },
      { type: 'failed', message: 'Network error' },
    ])
  })
})
