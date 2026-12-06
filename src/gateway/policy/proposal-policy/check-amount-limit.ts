import { assertNever } from '../../../../contract/errors/assert-never'
import { BlockCode } from '../../../../contract/gateway/policy-decision.types'
import { FixAction } from '../../../../contract/cases/case-enums.consts'
import { blocked } from './blocked'
import { majorToMinor } from './major-to-minor'

import type { PolicyBlocked } from '../../../../contract/gateway/policy-decision.types'
import type { EvidenceBundle } from '../../../../contract/cases/evidence-bundle.types'

/** Largest `return_to_sender`, in major units of the payment currency. Returns send money back where it came from, which is low risk. Above this the proposal is blocked and the case is escalated. */
export const MAX_RETURN_AMOUNT = 100_000n

/** Largest `resend_corrected`, in major units of the payment currency. A resend sends money to new details, the riskier direction, so the limit is lower. */
export const MAX_RESEND_AMOUNT = 25_000n

function maxAmountMajor(action: FixAction): bigint | undefined {
  switch (action) {
    case FixAction.ReturnToSender:
      return MAX_RETURN_AMOUNT
    case FixAction.ResendCorrected:
      return MAX_RESEND_AMOUNT
    case FixAction.RequestInfo:
    case FixAction.Escalate:
      return undefined
    default:
      return assertNever(action)
  }
}

export function checkAmountLimit(action: FixAction, evidence: EvidenceBundle): PolicyBlocked | undefined {
  const limit = maxAmountMajor(action)

  if (limit === undefined) return undefined

  const { amount, currency } = evidence.payment

  if (amount <= majorToMinor(limit, currency)) return undefined

  return blocked(BlockCode.AmountAboveLimit, `${action} is limited to ${limit} ${currency}`)
}
