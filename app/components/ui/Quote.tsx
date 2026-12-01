import type { ReactNode } from 'react'

import styles from './Quote.module.css'

/** Props of `Quote`. */
interface QuoteProps {
  readonly children: ReactNode
  readonly caption: ReactNode
}

/** Text quoted from someone else (a customer message), with a caption that says where it came from. */
export function Quote({ children, caption }: QuoteProps) {
  return (
    <figure className={styles.figure}>
      <blockquote className={styles.quote}>{children}</blockquote>
      <figcaption className={styles.caption}>{caption}</figcaption>
    </figure>
  )
}
