import type { AccountKind } from '../../contract/ledger/accountKind'
import type { AccountId, CaseId, PaymentId, TransactionId } from '../../contract/ids/entityIds'
import type { LedgerReason } from '../../contract/ledger/ledgerReason'
import type { Currency } from '../../contract/money/currency'
import type { MinorUnits } from '../../contract/money/minorUnits'

/** Input of `LedgerWriter.post`. */
export interface PostTransactionRequest {
  readonly entries: readonly LedgerEntry[]
  readonly idempotencyKey: string
  readonly reason: LedgerReason
  readonly reference?: LedgerReference
}

/** Input of `LedgerWriter.reverse`. */
export interface ReverseTransactionRequest {
  readonly transactionId: TransactionId
  readonly idempotencyKey: string
}

/** Options of `LedgerReader.listTransactions`. */
export interface ListTransactionsOptions {
  readonly limit: number
  /** Only the transactions that belong to this case. */
  readonly caseId?: CaseId
  /**
   * Leaves out the transactions of cases on this route (a `cases.route` value), whether they reference the case or only its payment (hold
   * and failure postings). The mock ledger knows no cases, so it ignores this option.
   */
  readonly excludeCaseRoute?: string
}

/** A posted transaction. Never changed or deleted. */
export interface LedgerTransaction {
  readonly id: TransactionId
  readonly idempotencyKey: string
  readonly reason: LedgerReason
  readonly reversesId: TransactionId | null
  readonly reference: LedgerReference
  readonly createdAt: Date
  readonly entries: readonly LedgerEntry[]
}

/** The payment and case a transaction belongs to, so a case can link to its ledger transactions. */
export interface LedgerReference {
  readonly paymentId?: PaymentId
  readonly caseId?: CaseId
}

/** A signed amount on one account. Negative leaves the account, positive enters it. */
export interface LedgerEntry {
  readonly accountId: AccountId
  readonly amount: MinorUnits
  readonly currency: Currency
}

/** An account of the ledger. Every account has one currency. */
export interface LedgerAccount {
  readonly id: AccountId
  readonly name: string
  readonly kind: AccountKind
  readonly currency: Currency
}
