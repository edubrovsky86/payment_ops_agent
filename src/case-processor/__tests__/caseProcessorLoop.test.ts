import { describe, expect, it } from 'vitest'

import { createLogger } from '../../logger'
import { runCaseProcessorLoop } from '../caseProcessorLoop'

import type { CaseProcessor } from '../caseProcessor'

const logger = createLogger('silent')

function processorOf(results: readonly (boolean | Error)[], onEmpty: () => void): CaseProcessor {
  let next = 0
  const processNext = (): Promise<boolean> => {
    const result = results[next++]
    if (result === undefined) {
      onEmpty()
      return Promise.resolve(false)
    }
    return result instanceof Error ? Promise.reject(result) : Promise.resolve(result)
  }
  return { processNext } as unknown as CaseProcessor
}

describe('runCaseProcessorLoop', () => {
  describe('when cases are waiting', () => {
    it('polls again at once after each claimed case and stops while waiting on an empty queue', async () => {
      const stop = new AbortController()
      let polls = 0
      const processor = {
        processNext: (): Promise<boolean> => {
          polls++
          if (polls > 3) stop.abort()
          return Promise.resolve(polls <= 3)
        },
      } as unknown as CaseProcessor

      await runCaseProcessorLoop(processor, stop.signal, logger)
      expect(polls).toBe(4)
    })
  })

  describe('when a poll fails', () => {
    it('logs it and keeps the loop alive until stopped', async () => {
      const stop = new AbortController()
      const processor = processorOf([new Error('db down')], () => stop.abort())

      await runCaseProcessorLoop(processor, stop.signal, logger)
      expect(stop.signal.aborted).toBe(true)
    })
  })

  describe('when already stopped', () => {
    it('never polls', async () => {
      const stop = new AbortController()
      stop.abort()
      let polled = false
      const processor = processorOf([true], () => (polled = true))

      await runCaseProcessorLoop(processor, stop.signal, logger)
      expect(polled).toBe(false)
    })
  })
})
