import { formatTimestamp } from '../../../../components/labels/format-time'
import { LEDGER_REASON_LABEL } from '../../../../components/labels/ledger-labels'
import { MoneyText } from '../../../../components/money-text'
import { SURFACE_CLASS } from '../../../../components/ui/panel'
import { ReversalDecisionForm } from './reversal-decision-form'

import type { ReversalRequestView } from '../../../../../contract/api/reversal-api.types'

function approvalsText(request: ReversalRequestView): string {
  const approvers = request.decisions.map((decision) => decision.reviewer)
  const count = `${approvers.length} of ${request.approvalsRequired}`

  return approvers.length === 0 ? count : `${count} (${approvers.join(', ')})`
}

/**
 * The open reversal requests, oldest first: what would be reversed and why, the entries the reversal posts, the
 * approvals so far, and the decision form.
 */
export function ReversalRequestList({ requests }: { requests: readonly ReversalRequestView[] }) {
  return (
    <ol aria-label="Open reversal requests" className="flex flex-col gap-3">
      {requests.map((request) => (
        <li key={request.id} className={SURFACE_CLASS}>
          <article aria-label={`Reversal of ${request.transactionId}`} className="flex flex-col gap-3">
            <p className="flex flex-wrap items-baseline gap-x-3">
              <strong>Reverse {LEDGER_REASON_LABEL[request.transactionReason]}</strong>
              <span className="text-sm wrap-anywhere text-muted">{request.transactionId}</span>
            </p>
            <dl className="flex flex-col gap-1 text-sm">
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-muted">Requested by</dt>
                <dd>
                  {request.requestedBy}, {formatTimestamp(request.createdAt)}
                </dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-muted">Reason</dt>
                <dd className="wrap-anywhere">{request.reason}</dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-muted">Approvals</dt>
                <dd>{approvalsText(request)}</dd>
              </div>
            </dl>
            <div className="flex flex-col gap-1 text-sm">
              <p className="font-semibold">The reversal posts</p>
              <ul className="grid gap-1">
                {/* Entries have no id; a posted transaction's entries never change or reorder, so the position is stable. */}
                {request.entries.map((entry, index) => (
                  <li key={`${entry.accountName}-${index}`} className="flex max-w-md flex-wrap justify-between gap-x-4">
                    <span className="min-w-0 wrap-anywhere">{entry.accountName}</span>
                    <span className="ms-auto">
                      <MoneyText money={{ amount: entry.amount, currency: entry.currency }} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <ReversalDecisionForm requestId={request.id} subject={`the reversal of ${request.transactionId}`} />
          </article>
        </li>
      ))}
    </ol>
  )
}
