import type { ProposalView } from '../../../contract/api'
import { Text } from '../../components/primitives/Text'
import { countApprovals } from '../reviewAvailability'
import styles from './ApprovalProgress.module.css'

/** "1 of 2 approvals". */
export function ApprovalProgress({ view }: { view: ProposalView }) {
  return (
    <Text className={styles.progress}>
      {countApprovals(view)} of {view.approvalsRequired} approvals
    </Text>
  )
}
