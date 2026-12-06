import { cn } from '../class-names'
import { CELL_CLASS, HEADER_CELL_CLASS } from './cell-classes.consts'

import type { ComponentProps } from 'react'

/** The cell that names its row. */
export function RowHeader({ className, ...native }: ComponentProps<'th'>) {
  return <th {...native} scope="row" className={cn(CELL_CLASS, HEADER_CELL_CLASS, 'text-start', className)} />
}
