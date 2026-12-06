import type { Role } from '../../../contract/auth/session.types'
import { ROLE_LABEL } from './roleLabels.consts'
import { Badge } from '../ui/Badge'

/** The signed-in role. */
export function RoleBadge({ role }: { role: Role }) {
  const label = ROLE_LABEL[role]

  return <Badge tone="outline">{label}</Badge>
}
