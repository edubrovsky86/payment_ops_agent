import type { ReactNode } from 'react'

import styles from './PageHeader.module.css'

/** Page title with optional controls (filters, status) beside it. */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className={styles.header}>
      <h1 className={styles.title}>{title}</h1>
      {children}
    </div>
  )
}
