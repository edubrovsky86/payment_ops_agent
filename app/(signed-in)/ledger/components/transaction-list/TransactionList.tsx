import type { ReactNode } from 'react'

import type { TransactionView } from '../../../../../contract/api/ledgerApi.types'
import type { AccountHolder } from '../../../../components/labels/ledgerLabels'
import { SURFACE_CLASS } from '../../../../components/ui/Panel'
import { TransactionItem } from './TransactionItem'

const LABEL = 'Transactions'

/**
 * Ledger transactions, newest first, each with its entries. `renderAction` adds a control under a transaction's
 * entries. With `customer`, that account shows by its holder.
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
    <ol aria-label={LABEL} className="flex flex-col gap-3">
      {transactions.map((transaction) => (
        <li key={transaction.id} className={SURFACE_CLASS}>
          <TransactionItem transaction={transaction} customer={customer} />
          {renderAction?.(transaction)}
        </li>
      ))}
    </ol>
  )
}
