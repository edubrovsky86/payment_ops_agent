import type { Role } from '../../../contract/auth/session'
import { ROLE_LABEL } from './roleLabels'
import { Badge } from '../ui/Badge'

/** The signed-in role. */
export function RoleBadge({ role }: { role: Role }) {
  return <Badge tone="outline">{ROLE_LABEL[role]}</Badge>
}
