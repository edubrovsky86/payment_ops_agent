import { describe, expect, it } from 'vitest'

import { ApiError } from '../../../api-client/api.errors'
import { demoBatchFailure } from '../demo-batch-outcome'

describe('demoBatchFailure', () => {
  it('keeps a refusal by the open-case guard apart from a failure', () => {
    expect([
      demoBatchFailure(new ApiError(409, 'too_many_open_cases', 'Too many open cases')),
      demoBatchFailure(new ApiError(500, 'internal', 'Server error')),
    ]).toStrictEqual([
      { type: 'refused', message: 'Too many open cases' },
      { type: 'failed', message: 'Server error' },
    ])
  })

  it('shows a generic message for an error that is not from the API', () => {
    expect(demoBatchFailure(new TypeError('fetch failed'))).toStrictEqual({
      type: 'failed',
      message: 'The request failed. Please try again.',
    })
  })
})
