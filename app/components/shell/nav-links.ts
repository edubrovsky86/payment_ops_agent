import { Role } from '../../../contract/auth/session.types'

/** One entry of the top navigation. */
export interface NavLink {
  readonly href: string
  readonly label: string
  /** Roles that see the link. */
  readonly roles: readonly Role[]
}

const ALL_ROLES: readonly Role[] = Object.values(Role)
/** The overview's path, which marks only itself as current. */
const ROOT_PATH = '/'

const NAV_LINKS: readonly NavLink[] = [
  { href: '/', label: 'Overview', roles: ALL_ROLES },
  { href: '/cases', label: 'Cases', roles: ALL_ROLES },
  { href: '/ledger', label: 'Ledger', roles: ALL_ROLES },
  { href: '/audit', label: 'Audit', roles: ALL_ROLES },
  { href: '/evals', label: 'Evals', roles: ALL_ROLES },
]

/**
 * The links a role sees in the top bar.
 * @param role - the signed-in role
 * @returns the links, in display order
 */
export function navLinksFor(role: Role): readonly NavLink[] {
  return NAV_LINKS.filter((link) => link.roles.includes(role))
}

/**
 * Whether a link is the current section. The overview is only the root path, every other link also covers
 * the pages below it.
 * @param href - the link target
 * @param pathname - the current path
 * @returns true for the link to mark with `aria-current`
 */
export function isCurrentSection(href: string, pathname: string): boolean {
  return href === ROOT_PATH ? pathname === ROOT_PATH : pathname === href || pathname.startsWith(`${href}/`)
}
