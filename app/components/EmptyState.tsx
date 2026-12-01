import { Text } from './primitives/Text'
import styles from './StateMessage.module.css'

/** Shown when a list has no rows. */
export function EmptyState({ message }: { message: string }) {
  return <Text className={styles.message}>{message}</Text>
}
