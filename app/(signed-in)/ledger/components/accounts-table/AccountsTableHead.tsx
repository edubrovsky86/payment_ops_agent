import { ColumnHeader } from '../../../../components/ui/data-table/ColumnHeader'
import { TableHead } from '../../../../components/ui/data-table/TableHead'

/** The accounts table's column headings. */
const HEADING = { account: 'Account', kind: 'Kind', currency: 'Currency', balance: 'Balance' } as const

/** The accounts table's header row; the balance is right-aligned like the amounts under it. */
export function AccountsTableHead() {
  return (
    <TableHead>
      <ColumnHeader>{HEADING.account}</ColumnHeader>
      <ColumnHeader>{HEADING.kind}</ColumnHeader>
      <ColumnHeader>{HEADING.currency}</ColumnHeader>
      <ColumnHeader align="end">{HEADING.balance}</ColumnHeader>
    </TableHead>
  )
}
