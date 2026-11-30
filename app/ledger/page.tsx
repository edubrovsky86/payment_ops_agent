import { Suspense } from 'react'

import { AppShell } from '../components/AppShell'
import { LoadingState } from '../components/LoadingState'
import { PageHeader } from '../components/PageHeader'
import { Stack } from '../components/Stack'
import { AccountsSection } from './components/AccountsSection'
import { TransactionsSection } from './components/TransactionsSection'

export default function LedgerPage() {
  return (
    <AppShell>
      <PageHeader title="Ledger" />
      <Stack>
        <Suspense fallback={<LoadingState label="Loading accounts" />}>
          <AccountsSection />
        </Suspense>
        <Suspense fallback={<LoadingState label="Loading transactions" />}>
          <TransactionsSection title="Transactions" />
        </Suspense>
      </Stack>
    </AppShell>
  )
}
