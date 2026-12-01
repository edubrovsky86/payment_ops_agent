import { AccountKind, LedgerReason } from '../../contract/ledger/ledgerEnums'
import { RailName } from '../../contract/rails/railTypes'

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

/** The bank's own accounts by the names an operations specialist uses. Customer accounts show their holder instead. */
const SYSTEM_ACCOUNT_LABEL: Readonly<Record<string, string>> = {
  holds_sepa: 'SEPA holds',
  suspense_sepa: 'SEPA suspense',
  rail_settlement_sepa: 'SEPA settlement',
  funding_sepa: 'EUR funding',
  holds_stable: 'USDC holds',
  suspense_stable: 'USDC suspense',
  rail_settlement_stable: 'USDC settlement',
  funding_stable: 'USDC funding',
}

/**
 * The name to show for a ledger account: a system account's label, the holder's name for the customer account the
 * case is about, or the account's own name when it is neither. The ledger preview names accounts by their `name`
 * column, which this compares with account ids: every account the seed and payment creation make has `name` equal to
 * `id` (schema 001 doesn't require it). Comparing ids needs the id in the preview API (plan step 5).
 * @param accountName - the account, as the ledger preview names it
 * @param customer - the customer account of the case and its holder
 * @returns for example `SEPA suspense` or `Bluebird SAS`
 */
export function accountDisplayName(
  accountName: string,
  customer: { readonly accountId: string; readonly holderName: string },
): string {
  if (accountName === customer.accountId) return customer.holderName

  return SYSTEM_ACCOUNT_LABEL[accountName] ?? accountName
}
