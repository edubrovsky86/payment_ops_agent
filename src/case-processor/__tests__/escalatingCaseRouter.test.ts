import { describe, expect, it } from 'vitest'

import { caseIdSchema } from '../../types/entityIds'
import { EscalatingCaseRouter, NO_ROUTER_REASON } from '../escalatingCaseRouter'

describe('EscalatingCaseRouter', () => {
  describe('routeCase', () => {
    it('escalates every case', async () => {
      const outcome = await new EscalatingCaseRouter().routeCase({
        caseId: caseIdSchema.parse('c'),
        lockedBy: 'w',
        attempts: 1,
        leaseExpiresAt: new Date(),
      })
      expect(outcome).toStrictEqual({ type: 'caseEscalated', reason: NO_ROUTER_REASON })
    })
  })
})
