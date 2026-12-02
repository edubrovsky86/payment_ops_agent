import { z } from 'zod'

/** Which side of the payment a screened party is. */
export const PartyRole = {
  Debtor: 'debtor',
  Creditor: 'creditor',
} as const
export type PartyRole = (typeof PartyRole)[keyof typeof PartyRole]

/** What a party was matched on. */
export const MatchBasis = {
  Name: 'name',
  WalletAddress: 'walletAddress',
} as const
export type MatchBasis = (typeof MatchBasis)[keyof typeof MatchBasis]

/**
 * What sanctions screening matched on a compliance case, for the compliance specialist who decides it: which party,
 * the list entry and its programme, the name or address that matched, and how close (Jaro-Winkler, 0 to 1).
 */
export const screeningMatchViewSchema = z.object({
  party: z.enum(PartyRole),
  basis: z.enum(MatchBasis),
  listedName: z.string().min(1),
  program: z.string().min(1),
  matchedOn: z.string().min(1),
  score: z.number().min(0).max(1),
})
export type ScreeningMatchView = z.infer<typeof screeningMatchViewSchema>
