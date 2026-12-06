import { ColumnHeader } from '../../../../../components/ui/dataTable/ColumnHeader'
import { TableHead } from '../../../../../components/ui/dataTable/TableHead'

/** The reconciliation table's columns; amounts are right-aligned. */
const COLUMNS = [
  { label: 'Check', align: 'start' },
  { label: 'Rail', align: 'start' },
  { label: 'Account', align: 'start' },
  { label: 'Ledger balance', align: 'end' },
  { label: 'Payments', align: 'end' },
  { label: 'Difference', align: 'end' },
  { label: 'Status', align: 'start' },
] as const

/** The reconciliation table's header row. */
export function ReconciliationTableHead() {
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
