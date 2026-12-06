import type { Session } from '../../../contract/auth/session.types'
import { LogoutButton } from './LogoutButton'
import { NavBar } from './nav-bar/NavBar'
import { RoleBadge } from './RoleBadge'

/**
 * The top bar's session part: navigation for the role, then who is signed in and sign out. From `md` up all of it
 * sits on the title's row; below, the navigation moves to a full-width row of its own under them.
 */
export function SessionBar({ session }: { session: Session }) {
  return (
    <>
      <NavBar role={session.role} className="order-last basis-full md:order-none md:basis-auto" />
      <div className="ms-auto flex items-center gap-2">
        {session.displayName} <RoleBadge role={session.role} />
        <LogoutButton />
      </div>
    </>
  )
}
