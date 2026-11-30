import type { Role } from '../../contract/auth/role'
import { ROLE_LABEL } from './roleLabels'
import styles from './RoleBadge.module.css'

/** The signed-in role. */
export function RoleBadge({ role }: { role: Role }) {
  return <span className={styles.roleBadge}>{ROLE_LABEL[role]}</span>
}
