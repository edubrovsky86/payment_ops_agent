import { describe, expect, it, vi } from 'vitest'

import { MAX_ATTEMPTS } from '../../cases/case-store.types'
import { createLogger } from '../../logger/logger'
import { MockCaseRouter } from '../../testing/mocks/mock-case-router'
import { caseIdSchema, proposalIdSchema } from '../../../contract/ids/entity-ids.types'
import {
  CASE_POLL_INTERVAL_MS,
  CASE_POLL_JITTER_MS,
  nextPollDelayMs,
  runCaseProcessorLoop,
} from '../case-processor-loop'
import { CaseProcessor } from '../case-processor'

import type { CaseRouter, ClaimedCase } from '../../cases/case-router.types'
import type { CaseQueue } from '../case-processor'

const logger = createLogger('silent')

function claimedCase(attempts: number): ClaimedCase {
  return { caseId: caseIdSchema.parse('case-1'), lockedBy: 'worker', attempts, leaseExpiresAt: new Date() }
}

function queueOf(
  claimed: ClaimedCase | undefined,
  escalationApplies = true,
): CaseQueue & { escalated: { claimed: ClaimedCase; reason: string }[]; released: ClaimedCase[] } {
  const escalated: { claimed: ClaimedCase; reason: string }[] = []
  const released: ClaimedCase[] = []

  return {
    escalated,
    released,
    claimNext: () => Promise.resolve(claimed),
    escalate: (escalatedCase, reason) => {
      escalated.push({ claimed: escalatedCase, reason })
      return Promise.resolve(escalationApplies)
    },
    release: (releasedCase) => {
      released.push(releasedCase)
      return Promise.resolve(true)
    },
  }
}

describe('CaseProcessor', () => {
  describe('processNext', () => {
    it('returns false and routes nothing when the queue is empty', async () => {
      const router = new MockCaseRouter(() => ({ type: 'caseLeaseLost' }))
      const processor = new CaseProcessor(queueOf(undefined), router, logger)

      expect(await processor.processNext()).toBe(false)
      expect(router.routed).toStrictEqual([])
    })

    it.each([
      { type: 'caseProposed', proposalId: proposalIdSchema.parse('p-1') },
      { type: 'caseEscalated', reason: 'sanctions' },
      { type: 'caseLeaseLost' },
    ] as const)('routes the claimed case and handles outcome $type', async (outcome) => {
      const claimed = claimedCase(1)
      const router = new MockCaseRouter(() => outcome)
      const queue = queueOf(claimed)

      expect(await new CaseProcessor(queue, router, logger).processNext()).toBe(true)
      expect(router.routed).toStrictEqual([claimed])
      expect(queue.escalated).toStrictEqual([])
    })

    it('escalates without routing when attempts exceed the limit', async () => {
      const claimed = claimedCase(MAX_ATTEMPTS + 1)
      const router = new MockCaseRouter(() => ({ type: 'caseLeaseLost' }))
      const queue = queueOf(claimed)

      expect(await new CaseProcessor(queue, router, logger).processNext()).toBe(true)
      expect(queue.escalated.map((entry) => entry.claimed)).toStrictEqual([claimed])
      expect(router.routed).toStrictEqual([])
    })

    it('logs lease loss, not an escalation, when the escalation did not apply', async () => {
      const spied = createLogger('silent')
      const warn = vi.spyOn(spied, 'warn')
      const queue = queueOf(claimedCase(MAX_ATTEMPTS + 1), false)

      await new CaseProcessor(queue, new MockCaseRouter(() => ({ type: 'caseLeaseLost' })), spied).processNext()
      expect(warn).toHaveBeenCalledTimes(1)
      expect(warn.mock.calls[0]?.[1]).toBe('Case lease lost before the case could be escalated')
    })

    it('still routes a case on its last allowed attempt', async () => {
      const router = new MockCaseRouter(() => ({ type: 'caseLeaseLost' }))
      const queue = queueOf(claimedCase(MAX_ATTEMPTS))

      await new CaseProcessor(queue, router, logger).processNext()
      expect(router.routed).toHaveLength(1)
      expect(queue.escalated).toStrictEqual([])
    })

    it('logs once and releases the case when the router throws', async () => {
      const failing = createLogger('silent')
      const error = vi.spyOn(failing, 'error')

      const router = new MockCaseRouter(() => {
        throw new Error('boom')
      })

      const queue = queueOf(claimedCase(1))

      expect(await new CaseProcessor(queue, router, failing).processNext()).toBe(true)
      expect(error).toHaveBeenCalledTimes(1)
      expect(queue.released).toHaveLength(1)
      expect(queue.escalated).toStrictEqual([])
    })
  })

  describe('releaseInFlight', () => {
    it('releases the case being routed', async () => {
      const claimed = claimedCase(1)
      const queue = queueOf(claimed)
      let routing: () => void = () => undefined
      const started = new Promise<void>((resolve) => (routing = resolve))

      const router: CaseRouter = {
        routeCase: () => {
          routing()
          return new Promise<never>(() => undefined)
        },
      }

      const processor = new CaseProcessor(queue, router, logger)

      void processor.processNext()
      await started

      await processor.releaseInFlight()
      expect(queue.released).toStrictEqual([claimed])
    })

    it('does nothing when idle', async () => {
      const queue = queueOf(undefined)

      await new CaseProcessor(queue, new MockCaseRouter(() => ({ type: 'caseLeaseLost' })), logger).releaseInFlight()
      expect(queue.released).toStrictEqual([])
    })
  })
})

function processorOf(results: readonly (boolean | Error)[], onEmpty: () => void): Pick<CaseProcessor, 'processNext'> {
  let next = 0

  const processNext = (): Promise<boolean> => {
    const result = results[next++]

    if (result === undefined) {
      onEmpty()
      return Promise.resolve(false)
    }

    return result instanceof Error ? Promise.reject(result) : Promise.resolve(result)
  }

  return { processNext }
}

describe('runCaseProcessorLoop', () => {
  describe('when cases are waiting', () => {
    it('polls again at once after each claimed case and stops while waiting on an empty queue', async () => {
      const stop = new AbortController()
      let polls = 0

      const processor: Pick<CaseProcessor, 'processNext'> = {
        processNext: (): Promise<boolean> => {
          polls++

          if (polls > 3) stop.abort()

          return Promise.resolve(polls <= 3)
        },
      }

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

describe('nextPollDelayMs', () => {
  it('is the interval plus a jitter below the maximum', () => {
    expect(nextPollDelayMs(0)).toBe(CASE_POLL_INTERVAL_MS)
    expect(nextPollDelayMs(0.5)).toBe(CASE_POLL_INTERVAL_MS + CASE_POLL_JITTER_MS / 2)
    expect(nextPollDelayMs(0.999999)).toBeLessThan(CASE_POLL_INTERVAL_MS + CASE_POLL_JITTER_MS)
  })
})
