import type { ComponentProps } from 'react'

import { cn } from './class-names'
import { HorizontalScroll } from './horizontal-scroll'

/**
 * Props of `DataTable`: the native table props. The caption names the table for assistive technology and is hidden.
 * `scrollClassName` styles the box the table scrolls in (a surface around the table).
 */
type DataTableProps = ComponentProps<'table'> & { readonly caption: string; readonly scrollClassName?: string }

/** Where a cell's content sits. `end` right-aligns amounts in left-to-right text. */
const CELL_ALIGN_CLASS = { start: 'text-start', end: 'text-end' } as const

/** Where a cell's content sits; it replaces the obsolete native `align` attribute. */
interface CellAlignment {
  readonly align?: keyof typeof CELL_ALIGN_CLASS
}

/**
 * A table of rows. Build it from `TableHead`, `TableBody`, `TableRow` and the cell components. A table wider than its
 * container scrolls sideways inside it instead of widening the page, and keyboard users can reach the scroll.
 */
export function DataTable({ caption, scrollClassName, children, className, ...native }: DataTableProps) {
  return (
    <HorizontalScroll label={caption} className={scrollClassName}>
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

/** Every cell's box: padding and the rule under its row. */
const CELL_CLASS = 'border-b border-border px-3 py-2'

/** A header cell's text. */
const HEADER_CELL_CLASS = 'text-sm font-semibold text-muted'

/** The header of a column. */
export function ColumnHeader({
  align = 'start',
  className,
  ...native
}: Omit<ComponentProps<'th'>, 'align'> & CellAlignment) {
  return (
    <th {...native} scope="col" className={cn(CELL_CLASS, HEADER_CELL_CLASS, CELL_ALIGN_CLASS[align], className)} />
  )
}

/** The cell that names its row. */
export function RowHeader({ className, ...native }: ComponentProps<'th'>) {
  return <th {...native} scope="row" className={cn(CELL_CLASS, HEADER_CELL_CLASS, 'text-start', className)} />
}

/** A data cell. */
export function Cell({ align = 'start', className, ...native }: Omit<ComponentProps<'td'>, 'align'> & CellAlignment) {
  return <td {...native} className={cn(CELL_CLASS, CELL_ALIGN_CLASS[align], className)} />
}
