import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LoadingState } from '../../components/LoadingState'
import { PageHeader } from '../../components/PageHeader'
import { FUNDING_NOTE } from './accountLabels'
import { AccountsSection } from './components/AccountsSection'
import { ReconciliationSection, SuspenseAgingSection } from './components/LedgerChecksSections'
import { ReversalRequestsSection } from './components/ReversalRequestsSection'
import { TransactionsSection } from './components/TransactionsSection'

export const metadata: Metadata = { title: 'Ledger' }

export default function LedgerPage() {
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
          <TransactionsSection title="Transactions" offerReversal />
        </Suspense>
      </div>
    </>
  )
}
