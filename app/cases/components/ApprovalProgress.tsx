import type { ProposalView } from '../../../src/api-contract'
import { countApprovals } from '../reviewAvailability'
import styles from './ApprovalProgress.module.css'

/** "1 of 2 approvals". */
export function ApprovalProgress({ view }: { view: ProposalView }) {
  return (
    <p className={styles.progress}>
      {countApprovals(view)} of {view.approvalsRequired} approvals
    </p>
  )
}
