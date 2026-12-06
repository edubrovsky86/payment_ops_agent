import { PolicyDecisionType } from '../../../../contract/gateway/policy-decision.types'

import type { PolicyBlocked, BlockCode } from '../../../../contract/gateway/policy-decision.types'

export function blocked(code: BlockCode, reason: string): PolicyBlocked {
  return { type: PolicyDecisionType.PolicyBlocked, code, reason }
}
