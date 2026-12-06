import { cn } from '../classNames'
import type { CellAlignment } from './cellClasses.consts'
import { CELL_ALIGN_CLASS, CELL_CLASS } from './cellClasses.consts'

import type { ComponentProps } from 'react'

/** A data cell. */
export function Cell({ align = 'start', className, ...native }: Omit<ComponentProps<'td'>, 'align'> & CellAlignment) {
  return <td {...native} className={cn(CELL_CLASS, CELL_ALIGN_CLASS[align], className)} />
}
