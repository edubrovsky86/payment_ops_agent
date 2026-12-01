import type { ComponentProps } from 'react'

import { cn } from './classNames'
import { HorizontalScroll } from './HorizontalScroll'

/** Props of `DataTable`: the native table props. The caption names the table for assistive technology and is hidden. */
type DataTableProps = ComponentProps<'table'> & { readonly caption: string }

/**
 * A table of rows. Build it from `TableHead`, `TableBody`, `TableRow` and the cell components. A table wider than its
 * container scrolls sideways inside it instead of widening the page, and keyboard users can reach the scroll.
 */
export function DataTable({ caption, children, className, ...native }: DataTableProps) {
  return (
    <HorizontalScroll label={caption}>
      <table {...native} className={cn('w-full border-collapse', className)}>
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </HorizontalScroll>
  )
}

/** The header row of a `DataTable`: its children are `ColumnHeader`s. */
export function TableHead({ children, ...native }: ComponentProps<'thead'>) {
  return (
    <thead {...native}>
      <tr>{children}</tr>
    </thead>
  )
}

/** The body of a `DataTable`. */
export function TableBody(props: ComponentProps<'tbody'>) {
  return <tbody {...props} />
}

/** One row: a `RowHeader` then `Cell`s. */
export function TableRow(props: ComponentProps<'tr'>) {
  return <tr {...props} />
}

/** Where a cell's content sits. `end` right-aligns amounts in left-to-right text. */
const CELL_ALIGN_CLASS = { start: 'text-start', end: 'text-end' } as const

/** Where a cell's content sits; it replaces the obsolete native `align` attribute. */
interface CellAlignment {
  readonly align?: keyof typeof CELL_ALIGN_CLASS
}

/** Every cell's box (padding and the rule under its row), and a header cell's text. */
const CELL_CLASS = { box: 'border-b border-border px-3 py-2', header: 'text-sm font-semibold text-muted' } as const

/** The header of a column. */
export function ColumnHeader({
  align = 'start',
  className,
  ...native
}: Omit<ComponentProps<'th'>, 'align'> & CellAlignment) {
  return (
    <th {...native} scope="col" className={cn(CELL_CLASS.box, CELL_CLASS.header, CELL_ALIGN_CLASS[align], className)} />
  )
}

/** The cell that names its row. */
export function RowHeader({ className, ...native }: ComponentProps<'th'>) {
  return <th {...native} scope="row" className={cn(CELL_CLASS.box, CELL_CLASS.header, 'text-start', className)} />
}

/** A data cell. */
export function Cell({ align = 'start', className, ...native }: Omit<ComponentProps<'td'>, 'align'> & CellAlignment) {
  return <td {...native} className={cn(CELL_CLASS.box, CELL_ALIGN_CLASS[align], className)} />
}
