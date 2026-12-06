import { BlockCode } from '../../../../contract/gateway/policy-decision.types'
import { FixAction } from '../../../../contract/cases/case-enums.consts'
import { blocked } from './blocked'

import type { PolicyBlocked } from '../../../../contract/gateway/policy-decision.types'
import type { Proposal } from '../../../../contract/gateway/proposal.types'

/** Resend parameters that would change what is sent. A resend keeps the original amount and currency (no foreign exchange). */
const IMMUTABLE_RESEND_PARAMS: readonly string[] = ['amount', 'currency']

export function checkResendImmutable(proposal: Proposal): PolicyBlocked | undefined {
  if (proposal.action !== FixAction.ResendCorrected) return undefined

  const changed = Object.keys(proposal.params).filter((key) => IMMUTABLE_RESEND_PARAMS.includes(key))

  if (changed.length === 0) return undefined

  return blocked(BlockCode.ResendChangesAmountOrCurrency, `A resend cannot change ${changed.join(' or ')}`)
}
