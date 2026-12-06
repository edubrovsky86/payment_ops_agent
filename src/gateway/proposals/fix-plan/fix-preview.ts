import { planFixPosting } from './fix-posting'

import type { LedgerEntry } from '../../../ledger'
import type { OpenProposal } from '../open-proposal'
import type { SuspenseAndHoldAccounts } from '../../../ledger'

/** Tag of `FixPreview`. */
export const FixPreviewType = {
  FixPreview: 'fixPreview',
} as const

/** The dry run of a proposal. */
export interface FixPreview {
  readonly type: typeof FixPreviewType.FixPreview
  readonly entries: readonly LedgerEntry[]
}

/**
 * The dry run of a proposal: the entries its approval would post, empty for a fix that moves no money.
 * @param open - the proposal with real values
 * @param railAccounts - the suspense and holds accounts of the payment's rail
 */
export function previewFix(open: OpenProposal, railAccounts: SuspenseAndHoldAccounts): FixPreview {
  const posting = planFixPosting(open.real.action, open.record.evidence, railAccounts)

  return { type: FixPreviewType.FixPreview, entries: posting?.entries ?? [] }
}
