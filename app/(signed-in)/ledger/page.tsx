import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LoadingState } from '../../components/LoadingState'
import { PageHeader } from '../../components/PageHeader'
import { Text } from '../../components/ui/Text'
import { Stack } from '../../components/ui/Stack'
import { FUNDING_NOTE } from './accountLabels'
import { AccountsSection } from './components/AccountsSection'
import { TransactionsSection } from './components/TransactionsSection'
import styles from './page.module.css'

export const metadata: Metadata = { title: 'Ledger' }

export default function LedgerPage() {
  return (
    <>
      <PageHeader title="Ledger" />
      <Text className={styles.note}>{FUNDING_NOTE}</Text>
      <Stack>
        <Suspense fallback={<LoadingState label="Loading accounts" />}>
          <AccountsSection />
        </Suspense>
        <Suspense fallback={<LoadingState label="Loading transactions" />}>
          <TransactionsSection title="Transactions" />
        </Suspense>
      </Stack>
    </>
  )
}
