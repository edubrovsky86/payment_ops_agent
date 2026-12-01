import type { ReactNode } from 'react'

import styles from './DataTable.module.css'

/** Props of `DataTable`. The caption names the table for assistive technology and is visually hidden. */
interface DataTableProps {
  readonly caption: string
  readonly children: ReactNode
  readonly className?: string
}

/** A table of rows. Build it from `TableHead`, `TableBody`, `TableRow` and the cell components. */
export function DataTable({ caption, children, className }: DataTableProps) {
  return (
    <table className={className === undefined ? styles.table : `${styles.table} ${className}`}>
      <caption className={styles.caption}>{caption}</caption>
      {children}
    </table>
  )
}

/** The header row of a `DataTable`: its children are `ColumnHeader`s. */
export function TableHead({ children }: { children: ReactNode }) {
  return (
    <thead>
      <tr>{children}</tr>
    </thead>
  )
}

/** The body of a `DataTable`. */
export function TableBody({ children }: { children: ReactNode }) {
  return <tbody>{children}</tbody>
}

/** One row: a `RowHeader` then `Cell`s. */
export function TableRow({ children }: { children: ReactNode }) {
  return <tr>{children}</tr>
}

/** Props of a cell. `align="end"` right-aligns amounts in left-to-right text. */
interface CellProps {
  readonly children: ReactNode
  readonly align?: 'end'
}

/** The header of a column. */
export function ColumnHeader({ children, align }: CellProps) {
  return (
    <th scope="col" className={alignClass(align)}>
      {children}
    </th>
  )
}

/** The cell that names its row. */
export function RowHeader({ children }: { children: ReactNode }) {
  return <th scope="row">{children}</th>
}

/** A data cell. */
export function Cell({ children, align }: CellProps) {
  return <td className={alignClass(align)}>{children}</td>
}

function alignClass(align: CellProps['align']): string | undefined {
  return align === undefined ? undefined : styles.amount
}
