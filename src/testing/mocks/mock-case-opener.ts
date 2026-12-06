import type { CaseOpener, OpenedCase } from '../../payments/case-opener'
import type { CaseId, PaymentId } from '../../../contract/ids/entity-ids.types'
import { caseIdSchema } from '../../../contract/ids/entity-ids.types'
import { attempt } from './attempt'

/** In-memory case opener: one case per payment, ids counted up. */
export class MockCaseOpener implements CaseOpener {
  public openCase(paymentId: PaymentId): Promise<OpenedCase> {
    return attempt(() => {
      const existing = this._cases.get(paymentId)
      if (existing) return { caseId: existing, created: false }

      const caseId = caseIdSchema.parse(`case-${this._cases.size + 1}`)

      this._cases.set(paymentId, caseId)

      return { caseId, created: true }
    })
  }

  private readonly _cases = new Map<PaymentId, CaseId>()
}
