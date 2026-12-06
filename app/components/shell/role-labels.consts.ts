import { Role } from '../../../contract/auth/session.types'

/** Display text of each value the UI shows. Records keyed by the enum-like objects stay exhaustive. */
export const ROLE_LABEL: Record<Role, string> = {
  [Role.Ops]: 'Ops',
  [Role.Compliance]: 'Compliance',
}
