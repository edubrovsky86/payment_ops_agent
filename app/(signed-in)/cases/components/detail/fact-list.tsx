import type { ReactNode } from 'react'

/** A description list in two columns: the terms as wide as the widest of them, the values in the rest. */
export function FactList({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-facts gap-x-4 gap-y-1">{children}</dl>
}
