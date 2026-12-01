'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import type { Role } from '../../contract/auth/session'
import styles from './NavBar.module.css'
import { isCurrentSection, navLinksFor } from './navLinks'

/** Main navigation for the signed-in role. The link of the current section is marked with `aria-current`. */
export function NavBar({ role }: { role: Role }) {
  const pathname = usePathname()

  return (
    <nav aria-label="Main">
      <ul className={styles.list}>
        {navLinksFor(role).map((link) => (
          <li key={link.href}>
            <Link href={link.href} aria-current={isCurrentSection(link.href, pathname) ? 'page' : undefined}>
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
