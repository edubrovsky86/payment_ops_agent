import { getServerApiClient } from '../../../api-client/serverApiClient'
import { settleCall, SectionResultType } from '../../../api-client/settleCall'
import { EmptyState } from '../../../components/EmptyState'
import { ErrorState } from '../../../components/ErrorState'
import { Panel } from '../../../components/ui/Panel'
import { TransactionList } from './TransactionList'

import type { CaseId } from '../../../../contract/ids/entityIds'

/** Props of `TransactionsSection`. Without `caseId` it shows the newest transactions of the whole ledger. */
interface TransactionsSectionProps {
  readonly title: string
  readonly caseId?: CaseId
}

/** Loads ledger transactions with their entries: all of them, or only those a case posted. */
export async function TransactionsSection({ title, caseId }: TransactionsSectionProps) {
  const result = await settleCall(async () =>
    (await getServerApiClient()).getTransactions(caseId === undefined ? {} : { caseId }),
  )

  return (
    <Panel title={title}>
      {result.type === SectionResultType.Failed ? (
        <ErrorState role="alert" message={result.message} />
      ) : result.value.transactions.length === 0 ? (
        <EmptyState message="No transactions." />
      ) : (
        <TransactionList transactions={result.value.transactions} />
      )}
    </Panel>
  )
}
