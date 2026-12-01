import Link from 'next/link'

import type { TransactionView } from '../../../../contract/api'
import { formatTimestamp } from '../../../components/formatTime'
import { LEDGER_REASON_LABEL } from '../../../components/ledgerLabels'
import { MoneyText } from '../../../components/MoneyText'
import { List, ListItem } from '../../../components/ui/List'
import { Strong, Text } from '../../../components/ui/Text'
import styles from './TransactionList.module.css'

/** Ledger transactions, newest first, each with its entries (negative leaves the account, positive enters it). */
export function TransactionList({ transactions }: { transactions: readonly TransactionView[] }) {
  return (
    <List ordered className={styles.list} label="Transactions">
      {transactions.map((transaction) => (
        <ListItem key={transaction.id} className={styles.item}>
          <Text className={styles.heading}>
            <Strong>{LEDGER_REASON_LABEL[transaction.reason]}</Strong>
            <Text inline className={styles.meta}>
              {formatTimestamp(transaction.createdAt)}
            </Text>
            {transaction.reversesId ? (
              <Text inline className={styles.meta}>
                reverses {transaction.reversesId}
              </Text>
            ) : null}
            {transaction.caseId ? <Link href={`/cases/${encodeURIComponent(transaction.caseId)}`}>Case</Link> : null}
          </Text>
          <List className={styles.entries}>
            {transaction.entries.map((entry, index) => (
              <ListItem key={`${entry.accountName}-${index}`}>
                <Text inline>{entry.accountName}</Text>
                <MoneyText money={{ amount: entry.amount, currency: entry.currency }} />
              </ListItem>
            ))}
          </List>
        </ListItem>
      ))}
    </List>
  )
}
