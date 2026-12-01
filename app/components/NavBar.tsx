'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import type { Role } from '../../contract/auth/session'
import { cn } from './ui/classNames'
import { isCurrentSection, navLinksFor } from './navLinks'

/** Main navigation for the signed-in role. The link of the current section is bold and marked `aria-current`. */
export function NavBar({ role }: { role: Role }) {
  const pathname = usePathname()

  return (
    <nav aria-label="Main">
      <ul className="m-0 flex list-none gap-4 p-0">
        {navLinksFor(role).map((link) => {
          const current = isCurrentSection(link.href, pathname)

          return (
            <li key={link.href}>
              <Link href={link.href} aria-current={current ? 'page' : undefined} className={cn(current && 'font-bold')}>
                {link.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
