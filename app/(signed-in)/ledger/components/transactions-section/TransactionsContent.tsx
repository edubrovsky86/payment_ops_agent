import Link from 'next/link'
import type { ReactNode } from 'react'

import { lastPage, listHref } from '../../../../components/lists/searchFilters'
import { EmptyState } from '../../../../components/states/EmptyState'
import { RequestReversalForm } from '../reversals/RequestReversalForm'
import { TransactionList } from '../transaction-list/TransactionList'
import { TransactionsPager } from './TransactionsPager'
import { LedgerReason } from '../../../../../contract/ledger/ledgerEnums.consts'

import type { TransactionsResponse, TransactionView } from '../../../../../contract/api/ledgerApi.types'
import type { AccountHolder } from '../../../../components/labels/ledgerLabels'

/** Props of `TransactionsContent`. `paged` shows the pager: the whole ledger is paged, a case's transactions are not. */
interface TransactionsContentProps {
  readonly list: TransactionsResponse
  readonly paged: boolean
  readonly offerReversal: boolean
  readonly customer: AccountHolder | undefined
}

const PAST_THE_END = 'This page is past the end of the ledger.'
const LAST_PAGE_LINK = 'Go to the last page'

/**
 * The reversal control of each manual (funding) posting: only those are reversible (src/gateway/README.md, Reversals). A
 * reversal is newer than what it reverses, so a reversed posting on this page has its reversal on this page or an
 * earlier one. When it is on an earlier page the control still shows, and the gateway refuses a second reversal.
 */
function reversalAction(transactions: readonly TransactionView[]): (transaction: TransactionView) => ReactNode {
  const reversed = new Set(transactions.map((transaction) => transaction.reversesId))

  return function ReversalAction(transaction) {
    if (transaction.reason !== LedgerReason.Funding || reversed.has(transaction.id)) return null

    return <RequestReversalForm transactionId={transaction.id} />
  }
}

/** A non-empty ledger's page of transactions with its pager, or a link back when the page is past the end. */
export function TransactionsContent({ list, paged, offerReversal, customer }: TransactionsContentProps) {
  const lastPageHref = listHref('/ledger', { page: lastPage(list) })

  if (list.transactions.length === 0) {
    return (
      <>
        <EmptyState message={PAST_THE_END} />
        <Link href={lastPageHref} className="self-start">
          {LAST_PAGE_LINK}
        </Link>
      </>
    )
  }

  const options = {
    ...(customer ? { customer } : {}),
    ...(offerReversal ? { renderAction: reversalAction(list.transactions) } : {}),
  }
  const pager = paged ? <TransactionsPager list={list} /> : null

  return (
    <>
      <TransactionList transactions={list.transactions} {...options} />
      {pager}
    </>
  )
}
