import type { ProposalView } from '../../../../contract/api'
import { countApprovals } from '../reviewAvailability'

/** "1 of 2 approvals". */
export function ApprovalProgress({ view }: { view: ProposalView }) {
  return (
    <p className="m-0 text-sm text-muted">
      {countApprovals(view)} of {view.approvalsRequired} approvals
    </p>
  )
}
