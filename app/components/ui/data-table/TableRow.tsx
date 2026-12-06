import type { ComponentProps } from 'react'

/** One row: a `RowHeader` then `Cell`s. */
export function TableRow(props: ComponentProps<'tr'>) {
  return <tr {...props} />
}
