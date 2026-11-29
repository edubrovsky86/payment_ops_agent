import styles from './StateMessage.module.css'

/** Shown when a list has no rows. */
export function EmptyState({ message }: { message: string }) {
  return <p className={styles.message}>{message}</p>
}
