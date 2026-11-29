import { describe, expect, it } from 'vitest'

import { CASE_POLL_INTERVAL_MS, CASE_POLL_JITTER_MS, nextPollDelayMs } from '../caseProcessorPolling'

describe('nextPollDelayMs', () => {
  it('is the interval plus a jitter below the maximum', () => {
    expect(nextPollDelayMs(0)).toBe(CASE_POLL_INTERVAL_MS)
    expect(nextPollDelayMs(0.5)).toBe(CASE_POLL_INTERVAL_MS + CASE_POLL_JITTER_MS / 2)
    expect(nextPollDelayMs(0.999999)).toBeLessThan(CASE_POLL_INTERVAL_MS + CASE_POLL_JITTER_MS)
  })
})
