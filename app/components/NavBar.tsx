'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import styles from './NavBar.module.css'

const NAV_LINKS = [{ href: '/cases', label: 'Cases' }] as const

/** Main navigation. The link of the current section is marked with `aria-current`. */
export function NavBar() {
  const pathname = usePathname()
  return (
    <nav aria-label="Main">
      <ul className={styles.list}>
        {NAV_LINKS.map((link) => (
          <li key={link.href}>
            <Link href={link.href} aria-current={pathname.startsWith(link.href) ? 'page' : undefined}>
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
