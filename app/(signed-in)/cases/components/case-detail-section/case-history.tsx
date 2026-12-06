import type { CaseId } from '../../../../../contract/ids/entity-ids.types'
import { Suspense } from 'react'
import { CaseStatus } from '../../../../../contract/cases/case-enums.consts'
import { LoadingState } from '../../../../components/states/loading-state'
import { SURFACE_CLASS } from '../../../../components/ui/panel'
import { cn } from '../../../../components/ui/class-names'
import { TransactionsSection } from '../../../ledger/components/transactions-section/transactions-section'
import { AuditTrail } from '../detail/audit-trail'

import type { CaseDetail } from '../../../../../contract/api/case-detail-api.types'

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

  return (
    <details open={detail.summary.status === CaseStatus.Closed} className={cn(SURFACE_CLASS, 'flex flex-col gap-4')}>
      <summary className="cursor-pointer text-lg font-bold">History: ledger transactions and audit trail</summary>
      <div className="mt-4 flex flex-col gap-4">
        <Suspense fallback={<LoadingState label="Loading ledger transactions" />}>
          <TransactionsSection title="Ledger transactions of this case" caseId={caseId} customer={customer} />
        </Suspense>
        <AuditTrail entries={detail.auditTrail} />
      </div>
    </details>
  )
}
