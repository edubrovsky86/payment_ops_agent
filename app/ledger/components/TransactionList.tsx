import Link from 'next/link'

import type { TransactionView } from '../../../src/api-contract'
import { formatTimestamp } from '../../components/formatTime'
import { LEDGER_REASON_LABEL } from '../../components/ledgerLabels'
import { MoneyText } from '../../components/MoneyText'
import styles from './TransactionList.module.css'

/** Ledger transactions, newest first, each with its entries (negative leaves the account, positive enters it). */
export function TransactionList({ transactions }: { transactions: readonly TransactionView[] }) {
  return (
    <ol className={styles.list} aria-label="Transactions">
      {transactions.map((transaction) => (
        <li key={transaction.id} className={styles.item}>
          <p className={styles.heading}>
            <strong>{LEDGER_REASON_LABEL[transaction.reason]}</strong>
            <span className={styles.meta}>{formatTimestamp(transaction.createdAt)}</span>
            {transaction.reversesId ? <span className={styles.meta}>reverses {transaction.reversesId}</span> : null}
            {transaction.caseId ? <Link href={`/cases/${encodeURIComponent(transaction.caseId)}`}>Case</Link> : null}
          </p>
          <ul className={styles.entries}>
            {transaction.entries.map((entry, index) => (
              <li key={`${entry.accountName}-${index}`}>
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
