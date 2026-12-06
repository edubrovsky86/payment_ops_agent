import { toMinorUnits } from '../../../../../../contract/money/minor-units'
import { accountDisplayName } from '../../../../../components/labels/ledger-labels'

import type { LedgerPreview } from '../../../../../../contract/api/case-detail-api.types'
import type { EvidenceBundle } from '../../../../../../contract/cases/evidence-bundle.types'
import type { Currency } from '../../../../../../contract/money/currency'
import type { MinorUnits } from '../../../../../../contract/money/minor-units'

/*
 * The words of the decision panel: what the fix does, who proposed it, what it posts, and how far its approvals are.
 * Pure functions of the case, so the panel only lays them out.
 */

/** Tags of `PostingDirection`: money leaving an account or entering one. */
export const PostingDirection = { Leaves: 'leaves', Enters: 'enters' } as const

export type PostingDirection = (typeof PostingDirection)[keyof typeof PostingDirection]

/** One line of what a fix posts, with the account by name and the amount without its sign. */
export interface PostingLine {
  readonly direction: PostingDirection
  readonly account: string
  readonly amount: MinorUnits
  readonly currency: Currency
}

/**
 * What the fix posts, as lines that say which account the money leaves and which it enters.
 * @param preview - the dry run of the fix
 * @param evidence - the case evidence, for the customer account's holder
 * @returns one line per entry, in the dry run's order
 */
export function postingLines(preview: LedgerPreview, evidence: EvidenceBundle): readonly PostingLine[] {
  return preview.entries.map((entry) => ({
    direction: entry.amount < 0n ? PostingDirection.Leaves : PostingDirection.Enters,
    // The debited account belongs to the payment's debtor, whose name the payment carries (the account record may
    // only know its id).
    account: accountDisplayName(entry.accountId, entry.accountName, {
      accountId: evidence.debtorAccount.accountId,
      holderName: evidence.payment.debtor.name,
    }),
    amount: toMinorUnits(entry.amount < 0n ? 0n - entry.amount : entry.amount),
    currency: entry.currency,
  }))
}
