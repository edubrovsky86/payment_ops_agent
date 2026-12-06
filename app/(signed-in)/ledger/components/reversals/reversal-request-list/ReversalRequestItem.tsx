import { formatTimestamp } from '../../../../../components/labels/formatTime'
import { LEDGER_REASON_LABEL } from '../../../../../components/labels/ledgerLabels'
import { EntryLine } from '../../EntryLine'
import { ReversalDecisionForm } from '../ReversalDecisionForm'

import type { ReversalRequestView } from '../../../../../../contract/api/reversalApi.types'

/** The terms of a request's description list. */
const TERM = { requestedBy: 'Requested by', reason: 'Reason', approvals: 'Approvals' } as const

const ENTRIES_HEADING = 'The reversal posts'

/** How many approvals the request has of those it needs, and who gave them. */
function approvalsText(request: ReversalRequestView): string {
  const approvers = request.decisions.map((decision) => decision.reviewer)
  const count = `${approvers.length} of ${request.approvalsRequired}`

  return approvers.length === 0 ? count : `${count} (${approvers.join(', ')})`
}

/** One reversal request: what would be reversed and why, the entries it posts, its approvals and the decision form. */
export function ReversalRequestItem({ request }: { request: ReversalRequestView }) {
  const label = `Reversal of ${request.transactionId}`
  const title = `Reverse ${LEDGER_REASON_LABEL[request.transactionReason]}`
  const requested = `${request.requestedBy}, ${formatTimestamp(request.createdAt)}`
  const approvals = approvalsText(request)
  const subject = `the reversal of ${request.transactionId}`

  return (
    <article aria-label={label} className="flex flex-col gap-3">
      <p className="flex flex-wrap items-baseline gap-x-3">
        <strong>{title}</strong>
        <span className="text-sm wrap-anywhere text-muted">{request.transactionId}</span>
      </p>
      <dl className="flex flex-col gap-1 text-sm">
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-muted">{TERM.requestedBy}</dt>
          <dd>{requested}</dd>
        </div>
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-muted">{TERM.reason}</dt>
          <dd className="wrap-anywhere">{request.reason}</dd>
        </div>
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-muted">{TERM.approvals}</dt>
          <dd>{approvals}</dd>
        </div>
      </dl>
      <div className="flex flex-col gap-1 text-sm">
        <p className="font-semibold">{ENTRIES_HEADING}</p>
        <ul className="grid gap-1">
          {/* Entries have no id; a posted transaction's entries never change or reorder, so the position is stable. */}
          {request.entries.map((entry, index) => (
            <EntryLine key={`${entry.accountName}-${index}`} account={entry.accountName} money={entry} />
          ))}
        </ul>
      </div>
      <ReversalDecisionForm requestId={request.id} subject={subject} />
    </article>
  )
}
