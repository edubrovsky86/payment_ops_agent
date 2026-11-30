import { Suspense } from 'react'

import { AppShell } from '../components/AppShell'
import { LoadingState } from '../components/LoadingState'
import { PageHeader } from '../components/PageHeader'
import { Stack } from '../components/Stack'
import { FUNDING_NOTE } from './accountLabels'
import { AccountsSection } from './components/AccountsSection'
import { TransactionsSection } from './components/TransactionsSection'
import styles from './page.module.css'

export default function LedgerPage() {
  return (
    <AppShell>
      <PageHeader title="Ledger" />
      <p className={styles.note}>{FUNDING_NOTE}</p>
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
