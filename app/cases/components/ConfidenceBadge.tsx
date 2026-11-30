import type { Confidence } from '../../../contract/gateway/confidence'
import { CONFIDENCE_LABEL } from '../../components/caseLabels'
import styles from './ConfidenceBadge.module.css'

/** How sure the proposal's author is, as text. */
export function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  return <span className={styles.confidence}>{CONFIDENCE_LABEL[confidence]}</span>
}
