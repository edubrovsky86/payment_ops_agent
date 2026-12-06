import type { Metadata } from 'next'
import { parsePage, type SearchParams } from '../../components/lists/searchFilters'
import { Suspense } from 'react'

import { LoadingState } from '../../components/states/LoadingState'
import { PageHeader } from '../../components/PageHeader'
import { AccountsSection } from './components/AccountsSection'
import { ReconciliationSection } from './components/ReconciliationSection'
import { SuspenseAgingSection } from './components/SuspenseAgingSection'
import { ReversalRequestsSection } from './components/ReversalRequestsSection'
import { TransactionsSection } from './components/transactions-section/TransactionsSection'

/** The note under the ledger title about the funding accounts. */
const FUNDING_NOTE = 'Funding is the simulated source of customer opening balances; it is negative by design.'

const TITLE = 'Ledger'
const TRANSACTIONS_TITLE = 'Transactions'

/** What each section's loading state says. */
const LOADING_LABEL = {
  reconciliation: 'Loading the reconciliation check',
  suspenseAging: 'Loading suspense by age',
  accounts: 'Loading accounts',
  reversalRequests: 'Loading reversal requests',
  transactions: 'Loading transactions',
} as const

export const metadata: Metadata = { title: TITLE }

/** The ledger: checks first, then accounts, open reversal requests, and the transactions a page at a time. */
export default async function LedgerPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const page = parsePage(await searchParams)

  return (
    <>
      <PageHeader title={TITLE} />
      <p className="text-sm text-muted">{FUNDING_NOTE}</p>
      <div className="flex flex-col gap-4">
        <Suspense fallback={<LoadingState label={LOADING_LABEL.reconciliation} />}>
          <ReconciliationSection />
        </Suspense>
        <Suspense fallback={<LoadingState label={LOADING_LABEL.suspenseAging} />}>
          <SuspenseAgingSection />
        </Suspense>
        <Suspense fallback={<LoadingState label={LOADING_LABEL.accounts} />}>
          <AccountsSection />
        </Suspense>
        <Suspense fallback={<LoadingState label={LOADING_LABEL.reversalRequests} />}>
          <ReversalRequestsSection />
        </Suspense>
        <Suspense fallback={<LoadingState label={LOADING_LABEL.transactions} />}>
          <TransactionsSection title={TRANSACTIONS_TITLE} offerReversal page={page} />
        </Suspense>
      </div>
    </>
  )
}
