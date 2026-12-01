import type { ReactNode } from 'react'

/**
 * A description list laid out as two columns: the terms as wide as the widest of them, the values in the rest. It is
 * laid out as a table (a 1px-wide term cell that doesn't wrap takes its content's width) because the grid template
 * `max-content 1fr` has no theme token.
 */
export function FactList({ children }: { children: ReactNode }) {
  return <dl className="m-0 table w-full">{children}</dl>
}

/** One term and its value in a `FactList`. */
export function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="table-row not-first:*:pt-1">
      <dt className="table-cell w-px pr-4 align-top whitespace-nowrap text-muted">{term}</dt>
      <dd className="m-0 table-cell align-top">{children}</dd>
    </div>
  )
}
