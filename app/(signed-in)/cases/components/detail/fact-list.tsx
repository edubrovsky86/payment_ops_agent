import type { ReactNode } from 'react'

/** A description list in two columns: the terms as wide as the widest of them, the values in the rest. */
export function FactList({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-facts gap-x-4 gap-y-1">{children}</dl>
}

/** One term and its value in a `FactList`. The row spans both columns and lines its cells up with the list's. */
export function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="col-span-2 grid grid-cols-subgrid">
      <dt className="text-muted">{term}</dt>
      <dd className="wrap-anywhere">{children}</dd>
    </div>
  )
}
