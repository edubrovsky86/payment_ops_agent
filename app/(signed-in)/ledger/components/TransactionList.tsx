import Link from 'next/link'

import type { TransactionView } from '../../../../contract/api'
import { formatTimestamp } from '../../../components/formatTime'
import { LEDGER_REASON_LABEL } from '../../../components/ledgerLabels'
import { MoneyText } from '../../../components/MoneyText'
import { SURFACE_CLASS } from '../../../components/ui/Panel'

/** Ledger transactions, newest first, each with its entries (negative leaves the account, positive enters it). */
export function TransactionList({ transactions }: { transactions: readonly TransactionView[] }) {
  return (
    <ol aria-label="Transactions" className="m-0 flex list-none flex-col gap-3 p-0">
      {transactions.map((transaction) => (
        <li key={transaction.id} className={SURFACE_CLASS}>
          <p className="mt-0 mb-2 flex flex-wrap items-baseline gap-3">
            <strong>{LEDGER_REASON_LABEL[transaction.reason]}</strong>
            <span className="text-sm text-muted">{formatTimestamp(transaction.createdAt)}</span>
            {transaction.reversesId ? (
              <span className="text-sm text-muted">reverses {transaction.reversesId}</span>
            ) : null}
            {transaction.caseId ? <Link href={`/cases/${encodeURIComponent(transaction.caseId)}`}>Case</Link> : null}
          </p>
          <ul className="m-0 grid list-none gap-1 p-0">
            {/* Entries have no id; a posted transaction's entries never change or reorder, so the position is stable. */}
            {transaction.entries.map((entry, index) => (
              <li key={`${entry.accountName}-${index}`} className="flex max-w-md justify-between gap-4">
                <span>{entry.accountName}</span>
                <MoneyText money={{ amount: entry.amount, currency: entry.currency }} />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  )
}
