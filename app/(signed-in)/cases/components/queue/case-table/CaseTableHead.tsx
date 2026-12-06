import { ColumnHeader } from '../../../../../components/ui/data-table/ColumnHeader'
import { TableHead } from '../../../../../components/ui/data-table/TableHead'

/** The case table's columns; the amount is right-aligned. */
const COLUMNS = [
  { label: 'Reference', align: 'start' },
  { label: 'Rail', align: 'start' },
  { label: 'Amount', align: 'end' },
  { label: 'Reason', align: 'start' },
  { label: 'Route', align: 'start' },
  { label: 'Status', align: 'start' },
  { label: 'Age', align: 'start' },
] as const

/** The case table's header row. */
export function CaseTableHead() {
  return (
    <TableHead>
      {COLUMNS.map((column) => (
        <ColumnHeader key={column.label} align={column.align}>
          {column.label}
        </ColumnHeader>
      ))}
    </TableHead>
  )
}
