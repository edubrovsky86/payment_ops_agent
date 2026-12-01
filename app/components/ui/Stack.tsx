import type { ReactNode } from 'react'

import styles from './Stack.module.css'

/**
 * Lays the sections of a page out in a column with even spacing.
 * @deprecated Write a `<div>` with flex utilities instead (app/CLAUDE.md, Components).
 *   Phase 2 inlines the uses; Phase 3 deletes it.
 */
export function Stack({ children }: { children: ReactNode }) {
  return <div className={styles.stack}>{children}</div>
}
