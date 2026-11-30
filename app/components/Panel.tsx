import { useId, type ReactNode } from 'react'

import styles from './Panel.module.css'

/** A titled box of content: a section with an accessible heading. */
export function Panel({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId()

  return (
    <section className={styles.panel} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.title}>
        {title}
      </h2>
      {children}
    </section>
  )
}
