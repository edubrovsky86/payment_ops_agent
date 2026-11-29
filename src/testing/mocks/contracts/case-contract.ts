import { describe, expect, it } from 'vitest'

import type { CaseOpener, CaseRouter } from '../../../cases/types'
import { caseIdSchema, paymentIdSchema } from '../../../types/ids'

/**
 * Registers the contract every `CaseOpener` must pass.
 * @param name - name of the implementation under test
 * @param createOpener - builds a fresh opener for each test
 */
export function describeCaseOpenerContract(name: string, createOpener: () => Promise<CaseOpener>): void {
  describe(`${name} case opener contract`, () => {
    it('opens one case per payment and returns the same case when asked again', async () => {
      const opener = await createOpener()
      const first = await opener.openCase(paymentIdSchema.parse('p1'))
      const again = await opener.openCase(paymentIdSchema.parse('p1'))
      const other = await opener.openCase(paymentIdSchema.parse('p2'))

      expect(first.created).toBe(true)
      expect(again).toStrictEqual({ caseId: first.caseId, created: false })
      expect(other.caseId).not.toBe(first.caseId)
    })
  })
}

/**
 * Registers the contract every `CaseRouter` must pass.
 * @param name - name of the implementation under test
 * @param createRouter - builds a router, and a claimed case it can route
 */
export function describeCaseRouterContract(name: string, createRouter: () => Promise<CaseRouter>): void {
  describe(`${name} case router contract`, () => {
    it('answers a claimed case with one of the known outcomes', async () => {
      const router = await createRouter()

      const outcome = await router.routeCase({
        caseId: caseIdSchema.parse('c1'),
        lockedBy: 'worker-1',
        attempts: 1,
        leaseExpiresAt: new Date('2026-01-01T00:03:00.000Z'),
      })

      expect(['caseProposed', 'caseEscalated', 'caseLeaseLost']).toContain(outcome.type)
    })
  })
}
