/** Where a cell's content sits. `end` right-aligns amounts in left-to-right text. */
export const CELL_ALIGN_CLASS = { start: 'text-start', end: 'text-end' } as const

/** Where a cell's content sits; it replaces the obsolete native `align` attribute. */
export interface CellAlignment {
  readonly align?: keyof typeof CELL_ALIGN_CLASS
}

/** Every cell's box: padding and the rule under its row. */
export const CELL_CLASS = 'border-b border-border px-3 py-2'

/** A header cell's text. */
export const HEADER_CELL_CLASS = 'text-sm font-semibold text-muted'
