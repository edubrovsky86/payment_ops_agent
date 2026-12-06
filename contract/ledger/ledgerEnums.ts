/** Why a ledger transaction was posted: one value per posting in src/ledger/README.md. Stored values never change. */
export const LedgerReason = {
  PaymentHold: 'payment_hold',
  PaymentRelease: 'payment_release',
  PaymentSettle: 'payment_settle',
  PaymentFail: 'payment_fail',
  PaymentReturn: 'payment_return',
  FixReturnToSender: 'fix_return_to_sender',
  FixResendCorrected: 'fix_resend_corrected',
  Reversal: 'reversal',
  Funding: 'funding',
} as const
export type LedgerReason = (typeof LedgerReason)[keyof typeof LedgerReason]

/** Whose money an account holds. */
export const AccountKind = {
  Customer: 'customer',
  System: 'system',
} as const
export type AccountKind = (typeof AccountKind)[keyof typeof AccountKind]

/**
 * Where a request to reverse a posted transaction stands. `open` waits for two approvals; `posted` means the reversal
 * is in the ledger; `rejected` means an approver refused it with a note, or the gateway found it no longer allowed.
 */
export const ReversalRequestStatus = {
  Open: 'open',
  Posted: 'posted',
  Rejected: 'rejected',
} as const
export type ReversalRequestStatus = (typeof ReversalRequestStatus)[keyof typeof ReversalRequestStatus]
