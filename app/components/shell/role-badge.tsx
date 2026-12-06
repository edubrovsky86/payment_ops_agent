import type { Role } from '../../../contract/auth/session.types'
import { ROLE_LABEL } from './role-labels.consts'
import { Badge } from '../ui/badge'

/** The signed-in role. */
export function RoleBadge({ role }: { role: Role }) {
  return <Badge tone="outline">{ROLE_LABEL[role]}</Badge>
}
