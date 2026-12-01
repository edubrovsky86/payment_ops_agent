'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import type { Role } from '../../contract/auth/session'
import styles from './NavBar.module.css'
import { Nav } from './primitives/Landmarks'
import { List, ListItem } from './primitives/List'
import { isCurrentSection, navLinksFor } from './navLinks'

/** Main navigation for the signed-in role. The link of the current section is marked with `aria-current`. */
export function NavBar({ role }: { role: Role }) {
  const pathname = usePathname()

  return (
    <Nav label="Main">
      <List className={styles.list}>
        {navLinksFor(role).map((link) => (
          <ListItem key={link.href}>
            <Link href={link.href} aria-current={isCurrentSection(link.href, pathname) ? 'page' : undefined}>
              {link.label}
            </Link>
          </ListItem>
        ))}
      </List>
    </Nav>
  )
}
