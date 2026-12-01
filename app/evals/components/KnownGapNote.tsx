import { Text } from '../../components/primitives/Text'
import styles from './KnownGapNote.module.css'

/** Says how many fixtures are left out of the resolved rate because they measure a documented gap. */
export function KnownGapNote({ count }: { count: number }) {
  if (count === 0) return null

  return (
    <Text className={styles.note}>
      {count} known {count === 1 ? 'gap' : 'gaps'} excluded from the resolved rate (a documented limit of screening, not
      a result of the model).
    </Text>
  )
}
