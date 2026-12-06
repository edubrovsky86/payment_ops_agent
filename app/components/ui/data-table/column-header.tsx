import { cn } from '../class-names'
import type { CellAlignment } from './cell-classes.consts'
import { CELL_ALIGN_CLASS, CELL_CLASS, HEADER_CELL_CLASS } from './cell-classes.consts'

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
