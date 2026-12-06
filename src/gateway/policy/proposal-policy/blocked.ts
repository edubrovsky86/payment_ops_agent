import { PolicyDecisionType } from '../../../../contract/gateway/policyDecision.types'

import type { PolicyBlocked, BlockCode } from '../../../../contract/gateway/policyDecision.types'

export function blocked(code: BlockCode, reason: string): PolicyBlocked {
  return { type: PolicyDecisionType.PolicyBlocked, code, reason }
}
