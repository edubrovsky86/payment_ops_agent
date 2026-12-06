import Link from 'next/link'

import { Pager } from '../../../components/lists/Pager'
import { lastPage, listHref, pageRange } from '../../../components/lists/searchFilters'
import { getServerApiClient } from '../../../api-client/serverApiClient'
import { settleCall, SectionResultType } from '../../../api-client/settleCall'
import { EmptyState } from '../../../components/states/EmptyState'
import { ErrorState } from '../../../components/states/ErrorState'
import { Panel } from '../../../components/ui/Panel'
import { RequestReversalForm } from './reversals/RequestReversalForm'
import { TransactionList } from './TransactionList'
import { LedgerReason } from '../../../../contract/ledger/ledgerEnums'

import type { TransactionsResponse, TransactionView } from '../../../../contract/api/ledgerApi'
import type { AccountHolder } from '../../../components/labels/ledgerLabels'

import type { ReactNode } from 'react'
import type { CaseId } from '../../../../contract/ids/entityIds'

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
