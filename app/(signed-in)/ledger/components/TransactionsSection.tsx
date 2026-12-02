import { getServerApiClient } from '../../../api-client/serverApiClient'
import { settleCall, SectionResultType } from '../../../api-client/settleCall'
import { EmptyState } from '../../../components/EmptyState'
import { ErrorState } from '../../../components/ErrorState'
import { Panel } from '../../../components/ui/Panel'
import { RequestReversalForm } from './RequestReversalForm'
import { TransactionList } from './TransactionList'
import { LedgerReason } from '../../../../contract/ledger/ledgerEnums'

import type { TransactionView } from '../../../../contract/api'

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
}

/** Loads ledger transactions with their entries: all of them, or only those a case posted. */
export async function TransactionsSection({ title, caseId, offerReversal = false }: TransactionsSectionProps) {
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
        <TransactionList
          transactions={result.value.transactions}
          {...(offerReversal ? { renderAction: reversalAction(result.value.transactions) } : {})}
        />
      )}
    </Panel>
  )
}

/**
 * The reversal control of each manual (funding) posting: only those are reversible (docs/domain.md, Reversals). A
 * reversal is newer than what it reverses, so a reversed posting in the list has its reversal in the list too; the
 * gateway refuses any other case anyway.
 */
function reversalAction(transactions: readonly TransactionView[]): (transaction: TransactionView) => ReactNode {
  const reversed = new Set(transactions.map((transaction) => transaction.reversesId))

  return function ReversalAction(transaction) {
    if (transaction.reason !== LedgerReason.Funding || reversed.has(transaction.id)) return null

    return <RequestReversalForm transactionId={transaction.id} />
  }
}
