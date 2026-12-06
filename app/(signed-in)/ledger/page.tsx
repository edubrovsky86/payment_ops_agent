import type { Metadata } from 'next'
import { parsePage, type SearchParams } from '../../components/lists/search-filters'
import { Suspense } from 'react'

import { LoadingState } from '../../components/states/loading-state'
import { PageHeader } from '../../components/page-header'
import { AccountsSection } from './components/accounts-section'
import { ReconciliationSection } from './components/reconciliation-section'
import { SuspenseAgingSection } from './components/suspense-aging-section'
import { ReversalRequestsSection } from './components/reversal-requests-section'
import { TransactionsSection } from './components/transactions-section/transactions-section'

/** The note under the ledger title about the funding accounts. */
const FUNDING_NOTE = 'Funding is the simulated source of customer opening balances; it is negative by design.'

export const metadata: Metadata = { title: 'Ledger' }

/** The ledger: checks first, then accounts, open reversal requests, and the transactions a page at a time. */
export default async function LedgerPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const page = parsePage(await searchParams)

  return (
    <>
      <PageHeader title="Ledger" />
      <p className="text-sm text-muted">{FUNDING_NOTE}</p>
      <div className="flex flex-col gap-4">
        <Suspense fallback={<LoadingState label="Loading the reconciliation check" />}>
          <ReconciliationSection />
        </Suspense>
        <Suspense fallback={<LoadingState label="Loading suspense by age" />}>
          <SuspenseAgingSection />
        </Suspense>
        <Suspense fallback={<LoadingState label="Loading accounts" />}>
          <AccountsSection />
        </Suspense>
        <Suspense fallback={<LoadingState label="Loading reversal requests" />}>
          <ReversalRequestsSection />
        </Suspense>
        <Suspense fallback={<LoadingState label="Loading transactions" />}>
          <TransactionsSection title="Transactions" offerReversal page={page} />
        </Suspense>
      </div>
    </>
  )
}
