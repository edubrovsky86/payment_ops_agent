import { cn } from '../class-names'
import { HorizontalScroll } from '../horizontal-scroll'

import type { ComponentProps } from 'react'

/**
 * Props of `DataTable`: the native table props. The caption names the table for assistive technology and is hidden.
 * `scrollClassName` styles the box the table scrolls in (a surface around the table).
 */
type DataTableProps = ComponentProps<'table'> & { readonly caption: string; readonly scrollClassName?: string }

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
