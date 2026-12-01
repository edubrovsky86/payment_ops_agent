import type { Confidence } from '../../../../contract/gateway/proposal'
import { CONFIDENCE_LABEL } from '../../../components/caseLabels'
import { Text } from '../../../components/ui/Text'
import styles from './ConfidenceBadge.module.css'

/** How sure the proposal's author is, as text. */
export function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  return (
    <Text inline className={styles.confidence}>
      {CONFIDENCE_LABEL[confidence]}
    </Text>
  )
}
