import { describe, expect, it, vi } from 'vitest'

import { MAX_ATTEMPTS } from '../../cases/caseLimits'
import { createLogger } from '../../logger'
import { MockCaseRouter } from '../../testing/mocks/mockCaseRouter'
import { caseIdSchema, proposalIdSchema } from '../../types/entityIds'
import { CaseProcessor } from '../caseProcessor'

import type { ClaimedCase } from '../../cases/caseRouter'
import type { CaseQueue } from '../caseQueue'

const logger = createLogger('silent')

function claimedCase(attempts: number): ClaimedCase {
  return { caseId: caseIdSchema.parse('case-1'), lockedBy: 'worker', attempts, leaseExpiresAt: new Date() }
}

function queueOf(claimed: ClaimedCase | undefined): CaseQueue & { escalated: ClaimedCase[] } {
  const escalated: ClaimedCase[] = []
  return {
    escalated,
    claimNext: () => Promise.resolve(claimed),
    escalateExhausted: (exhausted) => {
      escalated.push(exhausted)
      return Promise.resolve()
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
      expect(queue.escalated).toStrictEqual([claimed])
      expect(router.routed).toStrictEqual([])
    })

    it('still routes a case on its last allowed attempt', async () => {
      const router = new MockCaseRouter(() => ({ type: 'caseLeaseLost' }))
      const queue = queueOf(claimedCase(MAX_ATTEMPTS))

      await new CaseProcessor(queue, router, logger).processNext()
      expect(router.routed).toHaveLength(1)
      expect(queue.escalated).toStrictEqual([])
    })

    it('logs once and returns true when the router throws', async () => {
      const failing = createLogger('silent')
      const error = vi.spyOn(failing, 'error')
      const router = new MockCaseRouter(() => {
        throw new Error('boom')
      })
      const queue = queueOf(claimedCase(1))

      expect(await new CaseProcessor(queue, router, failing).processNext()).toBe(true)
      expect(error).toHaveBeenCalledTimes(1)
      expect(queue.escalated).toStrictEqual([])
    })
  })
})
