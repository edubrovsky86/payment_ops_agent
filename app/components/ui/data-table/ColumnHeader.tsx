import { cn } from '../classNames'
import type { CellAlignment } from './cellClasses.consts'
import { CELL_ALIGN_CLASS, CELL_CLASS, HEADER_CELL_CLASS } from './cellClasses.consts'

import type { ComponentProps } from 'react'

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
