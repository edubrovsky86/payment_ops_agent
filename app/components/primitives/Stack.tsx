import type { ReactNode } from 'react'

import styles from './Stack.module.css'

/** Lays the sections of a page out in a column with even spacing. */
export function Stack({ children }: { children: ReactNode }) {
  return <div className={styles.stack}>{children}</div>
}
