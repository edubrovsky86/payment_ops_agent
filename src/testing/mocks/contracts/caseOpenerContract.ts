import { describe, expect, it } from 'vitest'

import { paymentIdSchema } from '../../../../contract/ids/entityIds'

import type { CaseOpener } from '../../../payments/caseOpener'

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
