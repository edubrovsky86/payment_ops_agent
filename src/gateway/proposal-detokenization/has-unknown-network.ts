import { StablecoinNetwork } from '../../../contract/rails/rail-types'
import { FixAction } from '../../../contract/cases/case-enums.consts'

import type { Proposal } from '../../../contract/gateway/proposal.types'

const KNOWN_NETWORKS: readonly string[] = Object.values(StablecoinNetwork)

/** Whether an agent resend names a `network` the rail does not know. It has no token kind, so it is checked against this list. */
export function hasUnknownNetwork(proposal: Proposal): boolean {
  if (proposal.action !== FixAction.ResendCorrected) return false

  const { network } = proposal.params

  return network !== undefined && !KNOWN_NETWORKS.includes(network)
}
