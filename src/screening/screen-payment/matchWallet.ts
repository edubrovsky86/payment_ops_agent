import { EXACT_MATCH_SCORE } from '../jaroWinkler'
import type { PartyRole } from '../../../contract/cases/screeningMatch.types'
import { MatchBasis } from '../../../contract/cases/screeningMatch.types'
import type { ScreeningMatch } from './screeningResult.types'
import { ScreeningResultType } from './screeningResult.types'

import type { Party } from '../../../contract/rails/railTypes'
import type { SanctionsEntry } from '../sanctionsList.consts'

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
