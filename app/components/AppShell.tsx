import type { ReactNode } from 'react'

import { getServerApiClient } from '../api-client/serverApiClient'
import styles from './AppShell.module.css'
import { LogoutButton } from './LogoutButton'
import { NavBar } from './NavBar'
import { RoleBadge } from './RoleBadge'

/** The frame of every signed-in screen: top bar with navigation, the signed-in role and sign out, then the content. */
export async function AppShell({ children }: { children: ReactNode }) {
  const session = await (await getServerApiClient()).getSession()

  return (
    <div className={styles.shell}>
      <header className={styles.topBar}>
        <strong className={styles.title}>Payment Ops Agent</strong>
        <NavBar role={session.role} />
        <span className={styles.user}>
          {session.displayName} <RoleBadge role={session.role} />
          <LogoutButton />
        </span>
      </header>
      <main className={styles.content}>{children}</main>
    </div>
  )
}
