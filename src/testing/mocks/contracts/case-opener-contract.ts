import { describe, expect, it } from 'vitest'

import type { CaseOpener } from '../../../payments/case-opener'
import type { PaymentId } from '../../../../contract/ids/entity-ids.types'

/** An opener and two failed payments it can open cases for. */
export interface CaseOpenerContractFixture {
  readonly opener: CaseOpener
  readonly failedPayments: readonly [PaymentId, PaymentId]
}

/**
 * Registers the contract every `CaseOpener` must pass, the mock and the Postgres repository.
 * @param name - name of the implementation under test
 * @param createFixture - builds a fresh opener and its failed payments for each test
 */
export function describeCaseOpenerContract(
  name: string,
  createFixture: () => Promise<CaseOpenerContractFixture>,
): void {
  describe(`${name} case opener contract`, () => {
    it('opens one case per payment and returns the same case when asked again', async () => {
      const { opener, failedPayments } = await createFixture()
      const [p1, p2] = failedPayments
      const first = await opener.openCase(p1)
      const again = await opener.openCase(p1)
      const other = await opener.openCase(p2)

      expect(first.created).toBe(true)
      expect(again).toStrictEqual({ caseId: first.caseId, created: false })
      expect(other.created).toBe(true)
      expect(other.caseId).not.toBe(first.caseId)
    })
  })
}
