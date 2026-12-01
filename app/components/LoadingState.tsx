import { Text } from './primitives/Text'
import styles from './StateMessage.module.css'

/** Shown while a section waits for its data. */
export function LoadingState({ label }: { label: string }) {
  return (
    <Text role="status" className={styles.message}>
      {label}…
    </Text>
  )
}
