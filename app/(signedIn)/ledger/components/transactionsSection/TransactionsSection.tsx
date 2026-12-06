import { getCaseTransactions, getServerApiClient } from '../../../../apiClient/serverApiClient'
import { settleCall, SectionResultType } from '../../../../apiClient/settleCall'
import { EmptyState } from '../../../../components/states/EmptyState'
import { ErrorState } from '../../../../components/states/ErrorState'
import { Panel } from '../../../../components/ui/Panel'
import { TransactionsContent } from './TransactionsContent'

import type { AccountHolder } from '../../../../components/labels/ledgerLabels'
import type { CaseId } from '../../../../../contract/ids/entityIds.types'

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

const NO_TRANSACTIONS = 'No transactions.'

/** Loads ledger transactions with their entries: all of them, or only those a case posted. */
export async function TransactionsSection({
  title,
  caseId,
  offerReversal = false,
  page = 1,
  customer,
}: TransactionsSectionProps) {
  const result = await settleCall(async () =>
    caseId === undefined ? (await getServerApiClient()).getTransactions({ page }) : getCaseTransactions(caseId),
  )

  const content =
    result.type === SectionResultType.Failed ? (
      <ErrorState role="alert" message={result.message} />
    ) : result.value.total === 0 ? (
      <EmptyState message={NO_TRANSACTIONS} />
    ) : (
      <TransactionsContent
        list={result.value}
        paged={caseId === undefined}
        offerReversal={offerReversal}
        customer={customer}
      />
    )

  return <Panel title={title}>{content}</Panel>
}
