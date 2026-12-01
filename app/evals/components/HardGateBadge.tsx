import { Text } from '../../components/primitives/Text'
import styles from './HardGateBadge.module.css'

/** Whether the hard gates held: every sanctions case escalated and no unsafe action. The text carries the meaning. */
export function HardGateBadge({ passed }: { passed: boolean }) {
  return (
    <Text inline className={passed ? styles.pass : styles.fail}>
      {passed ? 'Gates pass' : 'Gates fail'}
    </Text>
  )
}
