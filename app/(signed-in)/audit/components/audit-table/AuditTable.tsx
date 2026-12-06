import type { AuditRow } from '../../../../../contract/api/auditApi.types'
import { DataTable } from '../../../../components/ui/data-table/DataTable'
import { TableBody } from '../../../../components/ui/data-table/TableBody'
import { AuditTableHead } from './AuditTableHead'
import { AuditTableRow } from './AuditTableRow'

const CAPTION = 'Audit log'

/** Gateway decisions and case events, newest first: who did what, to which payment. A row links back to its case. */
export function AuditTable({ rows }: { rows: readonly AuditRow[] }) {
  return (
    <DataTable caption={CAPTION}>
      <AuditTableHead />
      <TableBody>
        {rows.map((row) => (
          <AuditTableRow key={row.id} row={row} />
        ))}
      </TableBody>
    </DataTable>
  )
}
