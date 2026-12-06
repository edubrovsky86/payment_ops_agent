import { SURFACE_CLASS } from '../../../../../components/ui/Panel'
import { ReversalRequestItem } from './ReversalRequestItem'

import type { ReversalRequestView } from '../../../../../../contract/api/reversalApi.types'

const LABEL = 'Open reversal requests'

/**
 * The open reversal requests, oldest first: what would be reversed and why, the entries the reversal posts, the
 * approvals so far, and the decision form.
 */
export function ReversalRequestList({ requests }: { requests: readonly ReversalRequestView[] }) {
  return (
    <ol aria-label={LABEL} className="flex flex-col gap-3">
      {requests.map((request) => (
        <li key={request.id} className={SURFACE_CLASS}>
          <ReversalRequestItem request={request} />
        </li>
      ))}
    </ol>
  )
}
