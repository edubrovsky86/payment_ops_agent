import { ColumnHeader } from '../../../../components/ui/data-table/ColumnHeader'
import { TableHead } from '../../../../components/ui/data-table/TableHead'

/** The audit table's columns, in the order `AuditTableRow` fills them. */
const AUDIT_COLUMNS = ['Time', 'Payment', 'Who', 'Event', 'Action', 'Decision', 'Reason'] as const

/** The audit table's header row. */
export function AuditTableHead() {
  return (
    <TableHead>
      {AUDIT_COLUMNS.map((column) => (
        <ColumnHeader key={column}>{column}</ColumnHeader>
      ))}
    </TableHead>
  )
}
