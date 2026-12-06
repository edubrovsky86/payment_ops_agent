import { parseMoney } from '../../../../contract/money/money'
import type { PriorPaymentSpec } from './fixture-builder'

import type { RawPayment } from '../eval-fixture/eval-fixture.types'

const EARLIER_PAYMENT_AT = '2026-03-09T09:00:00.000Z'

interface PriorPaymentRequest {
  readonly specId: string
  /** The failed payment the prior one is built from. */
  readonly payment: RawPayment
  readonly prior: PriorPaymentSpec
  readonly index: number
}

export function buildPrior({ specId, payment: base, prior, index }: PriorPaymentRequest): RawPayment {
  return {
    id: `pay_${specId}_prior${index + 1}`,
    rail: base.rail,
    status: prior.status,
    amount: prior.amount === undefined ? base.amount : parseMoney(prior.amount, base.currency).amount.toString(),
    currency: base.currency,
    debtor: base.debtor,
    creditor: prior.creditor ?? base.creditor,
    remittanceText: prior.remittanceText ?? base.remittanceText,
    createdAt: EARLIER_PAYMENT_AT,
  }
}
