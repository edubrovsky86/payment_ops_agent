import { describe, expect, it, vi } from 'vitest'

import { createLogger } from '../../logger'
import { caseIdSchema } from '../../../contract/ids/entityIds'
import { EscalatingCaseRouter, NO_ROUTER_REASON } from '../escalatingCaseRouter'

import type { ClaimedCase } from '../../cases/caseRouter'

const claimed: ClaimedCase = {
  caseId: caseIdSchema.parse('c'),
  lockedBy: 'w',
  attempts: 1,
  leaseExpiresAt: new Date(),
}

function escalatorOf(applies: boolean): { escalate: ReturnType<typeof vi.fn<() => Promise<boolean>>> } {
  return { escalate: vi.fn(() => Promise.resolve(applies)) }
}

describe('EscalatingCaseRouter', () => {
  describe('routeCase', () => {
    it('escalates the case for real, with the reason, and warns', async () => {
      const escalator = escalatorOf(true)
      const logger = createLogger('silent')
      const warn = vi.spyOn(logger, 'warn')
      const error = vi.spyOn(logger, 'error')

      const outcome = await new EscalatingCaseRouter(escalator, logger, false).routeCase(claimed)

      expect(outcome).toStrictEqual({ type: 'caseEscalated', reason: NO_ROUTER_REASON })
      expect(escalator.escalate).toHaveBeenCalledWith(claimed, NO_ROUTER_REASON)
      expect(warn).toHaveBeenCalledTimes(1)
      expect(error).not.toHaveBeenCalled()
    })

    it('logs at error level in production', async () => {
      const logger = createLogger('silent')
      const error = vi.spyOn(logger, 'error')

      await new EscalatingCaseRouter(escalatorOf(true), logger, true).routeCase(claimed)
      expect(error).toHaveBeenCalledTimes(1)
    })

    it('reports a lost lease when the escalation did not apply', async () => {
      const outcome = await new EscalatingCaseRouter(escalatorOf(false), createLogger('silent'), false).routeCase(
        claimed,
      )
      expect(outcome).toStrictEqual({ type: 'caseLeaseLost' })
    })
  })
})
