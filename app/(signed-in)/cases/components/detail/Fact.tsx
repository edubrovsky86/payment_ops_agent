import type { ReactNode } from 'react'

/** One term and its value in a `FactList`. The row spans both columns and lines its cells up with the list's. */
export function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="col-span-2 grid grid-cols-subgrid">
      <dt className="text-muted">{term}</dt>
      <dd className="wrap-anywhere">{children}</dd>
    </div>
  )
}
