import Link from 'next/link'
import type { ReactNode } from 'react'

import type { TransactionView } from '../../../../contract/api/ledger-api.types'
import { formatTimestamp } from '../../../components/labels/format-time'
import {
  accountDisplayName,
  LEDGER_REASON_LABEL,
  ledgerAccountName,
  type AccountHolder,
} from '../../../components/labels/ledger-labels'
import { MoneyText } from '../../../components/money-text'
import { SURFACE_CLASS } from '../../../components/ui/panel'

/**
 * Ledger transactions, newest first, each with its entries (negative leaves the account, positive enters it). When an
 * account name and its amount don't fit on one line (a phone), the amount wraps below, still right-aligned.
 * `renderAction` adds a control under a transaction's entries. With `customer`, that account shows by its holder.
 */
export function TransactionList({
  transactions,
  renderAction,
  customer,
}: {
  transactions: readonly TransactionView[]
  /** What a reviewer can do with a transaction (request its reversal), shown under its entries. */
  renderAction?: (transaction: TransactionView) => ReactNode
  /** On a case page, the case's customer account, shown by its holder's name. */
  customer?: AccountHolder
}) {
  return (
    <ol aria-label="Transactions" className="flex flex-col gap-3">
      {transactions.map((transaction) => (
        <li key={transaction.id} className={SURFACE_CLASS}>
          <p className="mb-2 flex flex-wrap items-baseline gap-3">
            <strong>{LEDGER_REASON_LABEL[transaction.reason]}</strong>
            <span className="text-sm text-muted">{formatTimestamp(transaction.createdAt)}</span>
            {transaction.reversesId ? (
              <span className="text-sm text-muted">reverses {transaction.reversesId}</span>
            ) : null}
            {transaction.caseId ? <Link href={`/cases/${encodeURIComponent(transaction.caseId)}`}>Case</Link> : null}
          </p>
          <ul className="grid gap-1">
            {/* Entries have no id; a posted transaction's entries never change or reorder, so the position is stable. */}
            {transaction.entries.map((entry, index) => (
              <li key={`${entry.accountName}-${index}`} className="flex max-w-md flex-wrap justify-between gap-x-4">
                <span className="min-w-0 wrap-anywhere">
                  {customer
                    ? accountDisplayName(entry.accountId, entry.accountName, customer)
                    : ledgerAccountName(entry.accountId, entry.accountName)}
                </span>
                <span className="ms-auto">
                  <MoneyText money={{ amount: entry.amount, currency: entry.currency }} />
                </span>
              </li>
            ))}
          </ul>
          {renderAction?.(transaction)}
        </li>
      ))}
    </ol>
  )
}
