import type { ReactNode } from 'react'

import { getServerApiClient } from '../api-client/serverApiClient'
import styles from './AppShell.module.css'
import { LogoutButton } from './LogoutButton'
import { NavBar } from './NavBar'
import { Box } from './primitives/Box'
import { Header, Main } from './primitives/Landmarks'
import { Strong } from './primitives/Text'
import { RoleBadge } from './RoleBadge'

/** The frame of every signed-in screen: top bar with navigation, the signed-in role and sign out, then the content. */
export async function AppShell({ children }: { children: ReactNode }) {
  const session = await (await getServerApiClient()).getSession()

  return (
    <Box className={styles.shell}>
      <Header className={styles.topBar}>
        <Strong className={styles.title}>Payment Ops Agent</Strong>
        <NavBar role={session.role} />
        <Box className={styles.user}>
          {session.displayName} <RoleBadge role={session.role} />
          <LogoutButton />
        </Box>
      </Header>
      <Main className={styles.content}>{children}</Main>
    </Box>
  )
}
