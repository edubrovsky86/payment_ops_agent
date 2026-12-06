import { Suspense } from 'react'

import { CaseStatus } from '../../../../../contract/cases/caseEnums.consts'
import { type CaseId } from '../../../../../contract/ids/entityIds.types'
import { LoadingState } from '../../../../components/states/LoadingState'
import { SURFACE_CLASS } from '../../../../components/ui/Panel'
import { cn } from '../../../../components/ui/classNames'
import { TransactionsSection } from '../../../ledger/components/transactions-section/TransactionsSection'
import { AuditTrail } from '../detail/audit-trail/AuditTrail'

import type { CaseDetail } from '../../../../../contract/api/caseDetailApi.types'

const SUMMARY = 'History: ledger transactions and audit trail'
const TRANSACTIONS_TITLE = 'Ledger transactions of this case'
const LOADING_TRANSACTIONS = 'Loading ledger transactions'

/**
 * The case's ledger transactions and audit trail, folded away until the case is closed. The transactions name the
 * case's customer account by its holder.
 */
export async function CaseHistory({ detail: loading, caseId }: { detail: Promise<CaseDetail>; caseId: CaseId }) {
  const detail = await loading
  const customer = {
    accountId: detail.evidence.debtorAccount.accountId,
    holderName: detail.evidence.payment.debtor.name,
  }
  const closed = detail.summary.status === CaseStatus.Closed

  return (
    <details open={closed} className={cn(SURFACE_CLASS, 'flex flex-col gap-4')}>
      <summary className="cursor-pointer text-lg font-bold">{SUMMARY}</summary>
      <div className="mt-4 flex flex-col gap-4">
        <Suspense fallback={<LoadingState label={LOADING_TRANSACTIONS} />}>
          <TransactionsSection title={TRANSACTIONS_TITLE} caseId={caseId} customer={customer} />
        </Suspense>
        <AuditTrail entries={detail.auditTrail} />
      </div>
    </details>
  )
}
