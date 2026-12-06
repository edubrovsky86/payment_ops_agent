import type { ScreeningMatchView } from '../../../../../../contract/cases/screening-match.types'
import { MatchBasis, PartyRole } from '../../../../../../contract/cases/screening-match.types'

/** The party, and what screening compared, in words. */
const MATCHED_ON_LABEL: Record<MatchBasis, string> = {
  [MatchBasis.Name]: 'name',
  [MatchBasis.WalletAddress]: 'wallet address',
}

export const PERCENT = 100

/**
 * What sanctions screening matched, for the compliance specialist.
 * @param match - the match
 * @returns for example `The beneficiary's name "Viktor A. Morozoff" is 93% similar to "Viktor Morozov" on the OFAC SDN list.`
 */
export function screeningText(match: ScreeningMatchView): string {
  const party = match.party === PartyRole.Debtor ? "The sender's" : "The beneficiary's"
  const similar = `${Math.round(match.score * PERCENT)}% similar to`

  return `${party} ${MATCHED_ON_LABEL[match.basis]} "${match.matchedOn}" is ${similar} "${match.listedName}" on the ${match.program} list.`
}
