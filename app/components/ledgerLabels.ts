import { AccountKind } from '../../contract/ledger/accountKind'
import { LedgerReason } from '../../contract/ledger/ledgerReason'
import { RailName } from '../../contract/rails/railName'

/** Display text of each value the UI shows. Records keyed by the enum-like objects stay exhaustive. */
export const RAIL_LABEL: Record<RailName, string> = {
  [RailName.Sepa]: 'SEPA',
  [RailName.Stablecoin]: 'USDC',
}

export const LEDGER_REASON_LABEL: Record<LedgerReason, string> = {
  [LedgerReason.PaymentHold]: 'Payment hold',
  [LedgerReason.PaymentRelease]: 'Payment release',
  [LedgerReason.PaymentSettle]: 'Payment settled',
  [LedgerReason.PaymentFail]: 'Payment failed',
  [LedgerReason.PaymentReturn]: 'Payment returned',
  [LedgerReason.FixReturnToSender]: 'Fix: return to sender',
  [LedgerReason.FixResendCorrected]: 'Fix: resend corrected',
  [LedgerReason.Reversal]: 'Reversal',
  [LedgerReason.Funding]: 'Funding (opening balance)',
}

export const ACCOUNT_KIND_LABEL: Record<AccountKind, string> = {
  [AccountKind.Customer]: 'Customer',
  [AccountKind.System]: 'System',
}
