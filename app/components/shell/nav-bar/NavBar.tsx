'use client'

import { usePathname } from 'next/navigation'

import type { Role } from '../../../../contract/auth/session.types'
import { cn } from '../../ui/classNames'
import { isCurrentSection, navLinksFor } from '../navLinks'
import { NavBarLink } from './NavBarLink'

/** Props of `NavBar`. `className` places the bar in the header (on phones it takes a row of its own). */
interface NavBarProps {
  readonly role: Role
  readonly className?: string
}

const LABEL = 'Main'

/**
 * Main navigation for the signed-in role: a row of pill links, the current section filled and marked `aria-current`.
 * When the links don't fit (a phone), the row scrolls sideways inside the bar, never the page.
 */
export function NavBar({ role, className }: NavBarProps) {
  const pathname = usePathname()
  const links = navLinksFor(role).map((link) => ({ ...link, current: isCurrentSection(link.href, pathname) }))
  const navClassName = cn('min-w-0 overflow-x-auto', className)

  return (
    <nav aria-label={LABEL} className={navClassName}>
      <ul className="flex gap-1">
        {links.map((link) => (
          <li key={link.href} className="shrink-0">
            <NavBarLink href={link.href} label={link.label} current={link.current} />
          </li>
        ))}
      </ul>
    </nav>
  )
}
