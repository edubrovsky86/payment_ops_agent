import type { ReactNode } from 'react'

/** Props of `Disclosure`. */
interface DisclosureProps {
  readonly summary: ReactNode
  readonly children: ReactNode
  readonly open: boolean
  readonly className?: string
}

/** Content the reader can show or hide by its summary line. `open` sets whether it starts shown. */
export function Disclosure({ summary, children, open, className }: DisclosureProps) {
  return (
    <details className={className} open={open}>
      <summary>{summary}</summary>
      {children}
    </details>
  )
}
