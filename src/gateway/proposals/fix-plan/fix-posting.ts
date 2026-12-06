import { assertNever } from '../../../../contract/errors/assert-never'
import { transferEntries } from '../../../ledger'
import { FixAction } from '../../../../contract/cases/case-enums.consts'
import { LedgerReason } from '../../../../contract/ledger/ledger-enums.consts'

import type { LedgerEntry } from '../../../ledger'
import type { EvidenceBundle } from '../../../../contract/cases/evidence-bundle.types'
import type { SuspenseAndHoldAccounts } from '../../../ledger'

/** The entries of a fix and why they are posted. */
export interface FixPosting {
  readonly reason: LedgerReason
  readonly entries: readonly LedgerEntry[]
}

/**
 * Works out what a fix posts (src/ledger/README.md, Postings). The dry run shows this result and the approval posts
 * it, so what a reviewer sees is what is posted.
 * @param action - the fix
 * @param evidence - the case evidence: the failed payment and the customer account that paid
 * @param railAccounts - the suspense and holds accounts of the payment's rail
 * @returns the posting, or `undefined` for a fix that moves no money
 */
export function planFixPosting(
  action: FixAction,
  evidence: EvidenceBundle,
  railAccounts: SuspenseAndHoldAccounts,
): FixPosting | undefined {
  const { payment, debtorAccount } = evidence
  const customerAccount = debtorAccount.accountId
  const money = { amount: payment.amount, currency: payment.currency }

  switch (action) {
    case FixAction.ReturnToSender:
      return {
        reason: LedgerReason.FixReturnToSender,
        entries: transferEntries({ from: railAccounts.suspense, to: customerAccount }, money),
      }
    case FixAction.ResendCorrected:
      return {
        reason: LedgerReason.FixResendCorrected,
        entries: transferEntries({ from: railAccounts.suspense, to: railAccounts.holds }, money),
      }
    case FixAction.RequestInfo:
    case FixAction.Escalate:
      return undefined
    default:
      return assertNever(action)
  }
}
