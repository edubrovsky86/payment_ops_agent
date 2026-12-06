import { EXACT_MATCH_SCORE } from '../jaro-winkler'
import type { PartyRole } from '../../../contract/cases/screening-match.types'
import { MatchBasis } from '../../../contract/cases/screening-match.types'
import type { ScreeningMatch } from './screening-result.types'
import { ScreeningResultType } from './screening-result.types'

import type { Party } from '../../../contract/rails/rail-types'
import type { SanctionsEntry } from '../sanctions-list.consts'

export function matchWallet(party: Party, role: PartyRole, entry: SanctionsEntry): ScreeningMatch[] {
  // Case-insensitive: right for hex (EVM) addresses; for case-sensitive formats it can only add false positives.
  const account = party.account.trim().toLowerCase()
  const listed = entry.walletAddresses.find((address) => address.toLowerCase() === account)
  if (listed === undefined) return []

  return [
    {
      type: ScreeningResultType.ScreeningMatch,
      party: role,
      basis: MatchBasis.WalletAddress,
      entry,
      matchedOn: listed,
      score: EXACT_MATCH_SCORE,
    },
  ]
}
