import type { ComponentProps } from 'react'

/** The header row of a `DataTable`: its children are `ColumnHeader`s. */
export function TableHead({ children, ...native }: ComponentProps<'thead'>) {
  return (
    <thead {...native}>
      <tr>{children}</tr>
    </thead>
  )
}
