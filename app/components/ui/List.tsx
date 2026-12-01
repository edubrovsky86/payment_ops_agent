import type { ReactNode } from 'react'

/** Props of `List`. `ordered` is for lists whose order means something (oldest first, newest first). */
interface ListProps {
  readonly children: ReactNode
  readonly ordered?: boolean
  readonly className?: string
  readonly label?: string
}

/**
 * A list of items, numbered when `ordered`.
 * @deprecated Write a `<ul>` or `<ol>` with `<li>` instead (app/CLAUDE.md, Components).
 *   Phase 2 inlines the uses; Phase 3 deletes it.
 */
export function List({ children, ordered = false, className, label }: ListProps) {
  const Element = ordered ? 'ol' : 'ul'

  return (
    <Element className={className} aria-label={label}>
      {children}
    </Element>
  )
}

/**
 * One item of a `List`.
 * @deprecated Write a `<ul>` or `<ol>` with `<li>` instead (app/CLAUDE.md, Components).
 *   Phase 2 inlines the uses; Phase 3 deletes it.
 */
export function ListItem({ children, className }: { children: ReactNode; className?: string }) {
  return <li className={className}>{children}</li>
}
