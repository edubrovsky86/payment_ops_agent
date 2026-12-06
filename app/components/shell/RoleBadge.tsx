import type { Role } from '../../../contract/auth/session.types'
import { ROLE_LABEL } from './roleLabels.consts'
import { Badge } from '../ui/Badge'

/** The signed-in role. */
export function RoleBadge({ role }: { role: Role }) {
  return <Badge tone="outline">{ROLE_LABEL[role]}</Badge>
}
