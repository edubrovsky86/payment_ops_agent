import type { ReactNode } from 'react'

import styles from './PageHeader.module.css'
import { Box } from './primitives/Box'
import { Heading } from './primitives/Heading'

/** Page title with optional controls (filters, status) beside it. */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Box className={styles.header}>
      <Heading level="page" className={styles.title}>
        {title}
      </Heading>
      {children}
    </Box>
  )
}
