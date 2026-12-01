import type { Role } from '../../contract/auth/session'
import { Text } from './ui/Text'
import { ROLE_LABEL } from './roleLabels'
import styles from './RoleBadge.module.css'

/** The signed-in role. */
export function RoleBadge({ role }: { role: Role }) {
  return (
    <Text inline className={styles.roleBadge}>
      {ROLE_LABEL[role]}
    </Text>
  )
}
