import { CaseStatus } from '../../contract/cases/caseEnums'
import { CASE_STATUS_LABEL } from './caseLabels'
import { Text } from './primitives/Text'
import styles from './StatusBadge.module.css'

const STATUS_TONE_CLASS: Record<CaseStatus, string> = {
  [CaseStatus.New]: styles.toneNeutral,
  [CaseStatus.Processing]: styles.toneInfo,
  [CaseStatus.NeedsReview]: styles.toneWarning,
  [CaseStatus.AwaitingInfo]: styles.toneInfo,
  [CaseStatus.Escalated]: styles.toneDanger,
  [CaseStatus.Closed]: styles.toneSuccess,
}

/** A case status as a colored label. The text carries the meaning, the color only reinforces it. */
export function StatusBadge({ status }: { status: CaseStatus }) {
  return (
    <Text inline className={`${styles.badge} ${STATUS_TONE_CLASS[status]}`}>
      {CASE_STATUS_LABEL[status]}
    </Text>
  )
}
