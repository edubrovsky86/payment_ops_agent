import type { ReactNode } from 'react'

/** Props of `Disclosure`. */
interface DisclosureProps {
  readonly summary: ReactNode
  readonly children: ReactNode
  readonly open: boolean
  readonly className?: string
}

/**
 * Content the reader can show or hide by its summary line. `open` sets whether it starts shown.
 * @deprecated Write a `<details>` with `<summary>` instead (app/CLAUDE.md, Components).
 *   Phase 2 inlines the uses; Phase 3 deletes it.
 */
export function Disclosure({ summary, children, open, className }: DisclosureProps) {
  return (
    <details className={className} open={open}>
      <summary>{summary}</summary>
      {children}
    </details>
  )
}
