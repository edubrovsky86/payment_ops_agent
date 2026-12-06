'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import type { Role } from '../../../contract/auth/session.types'
import { cn } from '../ui/class-names'
import { isCurrentSection, navLinksFor } from './nav-links'

/** Props of `NavBar`. `className` places the bar in the header (on phones it takes a row of its own). */
interface NavBarProps {
  readonly role: Role
  readonly className?: string
}

/**
 * Main navigation for the signed-in role: a row of pill links, the current section filled and marked `aria-current`.
 * When the links don't fit (a phone), the row scrolls sideways inside the bar, never the page.
 */
export function NavBar({ role, className }: NavBarProps) {
  const pathname = usePathname()

  return (
    <nav aria-label="Main" className={cn('min-w-0 overflow-x-auto', className)}>
      <ul className="flex gap-1">
        {navLinksFor(role).map((link) => {
          const current = isCurrentSection(link.href, pathname)

          return (
            <li key={link.href} className="shrink-0">
              <Link
                href={link.href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'block rounded-md px-3 py-1.5 font-medium text-muted no-underline hover:bg-neutral-subtle hover:text-fg',
                  current && 'bg-info-subtle text-info-fg hover:bg-info-subtle hover:text-info-fg',
                )}
              >
                {link.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
