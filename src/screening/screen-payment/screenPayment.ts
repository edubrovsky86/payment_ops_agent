import { SAMPLE_SANCTIONS_LIST } from '../sanctionsList.consts'
import { PartyRole } from '../../../contract/cases/screeningMatch.types'
import { matchName } from './matchName'
import type { ScreeningMatch, ScreeningClear, ScreeningResult } from './screeningResult.types'
import { ScreeningResultType } from './screeningResult.types'
import { matchWallet } from './matchWallet'

import type { Party } from '../../../contract/rails/railTypes'
import type { SanctionsEntry } from '../sanctionsList.consts'

/** The two parties of a payment. */
export interface ScreenedPayment {
  readonly debtor: Party
  readonly creditor: Party
}

const CLEAR: ScreeningClear = { type: ScreeningResultType.ScreeningClear }

function screenParty(party: Party, role: PartyRole, list: readonly SanctionsEntry[]): ScreeningMatch[] {
  return list.flatMap((entry) => [...matchWallet(party, role, entry), ...matchName(party, role, entry)])
}

/**
 * Screens the debtor and the creditor of a payment (names and wallet addresses) against a sanctions list.
 * Returns the best match at or above `SANCTIONS_MATCH_THRESHOLD`, or clear. Pure and deterministic.
 */
export function screenPayment(
  payment: ScreenedPayment,
  list: readonly SanctionsEntry[] = SAMPLE_SANCTIONS_LIST,
): ScreeningResult {
  const matches = [
    ...screenParty(payment.debtor, PartyRole.Debtor, list),
    ...screenParty(payment.creditor, PartyRole.Creditor, list),
  ]
  return matches.reduce<ScreeningResult>(
    (best, match) => (best.type === ScreeningResultType.ScreeningClear || match.score > best.score ? match : best),
    CLEAR,
  )
}
