import Link from 'next/link'

import { Pager } from '../../../components/lists/pager'
import { lastPage, listHref, pageRange } from '../../../components/lists/search-filters'
import { getServerApiClient } from '../../../api-client/server-api-client'
import { settleCall, SectionResultType } from '../../../api-client/settle-call'
import { EmptyState } from '../../../components/states/empty-state'
import { ErrorState } from '../../../components/states/error-state'
import { Panel } from '../../../components/ui/panel'
import { RequestReversalForm } from './reversals/request-reversal-form'
import { TransactionList } from './transaction-list'
import { LedgerReason } from '../../../../contract/ledger/ledger-enums'

import type { TransactionsResponse, TransactionView } from '../../../../contract/api/ledger-api'
import type { AccountHolder } from '../../../components/labels/ledger-labels'

import type { ReactNode } from 'react'
import type { CaseId } from '../../../../contract/ids/entity-ids'

/**
 * Props of `TransactionsSection`. Without `caseId` it shows the newest transactions of the whole ledger. With
 * `offerReversal`, each funding posting not reversed in the list offers a reversal request.
 */
interface TransactionsSectionProps {
  readonly title: string
  readonly caseId?: CaseId
  readonly offerReversal?: boolean
  /** Which page of the whole ledger to show (not used with `caseId`, whose few transactions fit one page). */
  readonly page?: number
  /** The case's customer account and its holder, so it shows by name. */
  readonly customer?: AccountHolder
}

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

/** Where this page of the ledger sits, with links to the pages around it. */
function TransactionsPager({ list }: { list: TransactionsResponse }) {
  const range = pageRange(list)

  if (range.first === 0) return null

  return (
    <Pager
      first={range.first}
      last={range.last}
      total={list.total}
      previousHref={list.page > 1 ? listHref('/ledger', { page: list.page - 1 }) : null}
      nextHref={range.last < list.total ? listHref('/ledger', { page: list.page + 1 }) : null}
    />
  )
}

/** Loads ledger transactions with their entries: all of them, or only those a case posted. */
export async function TransactionsSection({
  title,
  caseId,
  offerReversal = false,
  page = 1,
  customer,
}: TransactionsSectionProps) {
  const result = await settleCall(async () =>
    (await getServerApiClient()).getTransactions(caseId === undefined ? { page } : { caseId }),
  )

  return (
    <Panel title={title}>
      {result.type === SectionResultType.Failed ? (
        <ErrorState role="alert" message={result.message} />
      ) : result.value.total === 0 ? (
        <EmptyState message="No transactions." />
      ) : result.value.transactions.length === 0 ? (
        <>
          <EmptyState message="This page is past the end of the ledger." />
          <Link href={listHref('/ledger', { page: lastPage(result.value) })} className="self-start">
            Go to the last page
          </Link>
        </>
      ) : (
        <>
          <TransactionList
            transactions={result.value.transactions}
            {...(customer ? { customer } : {})}
            {...(offerReversal ? { renderAction: reversalAction(result.value.transactions) } : {})}
          />
          {caseId === undefined ? <TransactionsPager list={result.value} /> : null}
        </>
      )}
    </Panel>
  )
}
