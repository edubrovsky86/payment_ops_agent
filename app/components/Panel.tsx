import type { ReactNode } from 'react'

import styles from './Panel.module.css'

/** A titled box of content: a section with an accessible heading. */
export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.panel}>
      <h2 className={styles.title}>{title}</h2>
      {children}
    </section>
  )
}
