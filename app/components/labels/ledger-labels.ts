import { AccountKind, LedgerReason } from '../../../contract/ledger/ledger-enums.consts'
import { RailName } from '../../../contract/rails/rail-types'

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

/** A customer account and the name of its holder. */
export interface AccountHolder {
  readonly accountId: string
  readonly holderName: string
}

/** The bank's own accounts by the names an operations specialist uses. Customer accounts show their holder instead. */
const SYSTEM_ACCOUNT_LABEL: Readonly<Record<string, string>> = {
  holds_sepa: 'SEPA holds',
  suspense_sepa: 'SEPA suspense',
  rail_settlement_sepa: 'SEPA settlement',
  funding_sepa: 'Demo funding (EUR)',
  holds_stable: 'USDC holds',
  suspense_stable: 'USDC suspense',
  rail_settlement_stable: 'USDC settlement',
  funding_stable: 'Demo funding (USDC)',
}

/**
 * The name to show for a ledger account where no case says whose it is: a system account's label, or the account's
 * own name.
 * @param accountId - the account id
 * @param accountName - the account's name in the ledger
 * @returns for example `SEPA suspense`
 */
export function ledgerAccountName(accountId: string, accountName: string): string {
  return SYSTEM_ACCOUNT_LABEL[accountId] ?? accountName
}

/**
 * The name to show for a ledger account: a system account's label, the holder's name for the customer account the
 * case is about, or the account's own name when it is neither.
 * @param accountId - the account id
 * @param accountName - the account's name in the ledger
 * @param customer - the customer account of the case and its holder
 * @returns for example `SEPA suspense` or `Bluebird SAS`
 */
export function accountDisplayName(accountId: string, accountName: string, customer: AccountHolder): string {
  if (accountId === customer.accountId) return customer.holderName

  return ledgerAccountName(accountId, accountName)
}
