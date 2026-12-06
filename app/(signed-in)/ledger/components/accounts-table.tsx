import type { AccountView } from '../../../../contract/api/ledger-api.types'
import { ACCOUNT_KIND_LABEL, ledgerAccountName } from '../../../components/labels/ledger-labels'
import { MoneyText } from '../../../components/money-text'
import { Cell } from '../../../components/ui/data-table/cell'
import { ColumnHeader } from '../../../components/ui/data-table/column-header'
import { DataTable } from '../../../components/ui/data-table/data-table'
import { RowHeader } from '../../../components/ui/data-table/row-header'
import { TableBody } from '../../../components/ui/data-table/table-body'
import { TableHead } from '../../../components/ui/data-table/table-head'
import { TableRow } from '../../../components/ui/data-table/table-row'

/** Every account with its balance, summed from the ledger entries. */
export function AccountsTable({ accounts }: { accounts: readonly AccountView[] }) {
  return (
    <DataTable caption="Accounts">
      <TableHead>
        <ColumnHeader>Account</ColumnHeader>
        <ColumnHeader>Kind</ColumnHeader>
        <ColumnHeader>Currency</ColumnHeader>
        <ColumnHeader align="end">Balance</ColumnHeader>
      </TableHead>
      <TableBody>
        {accounts.map((account) => (
          <TableRow key={account.id}>
            <RowHeader>{ledgerAccountName(account.id, account.name)}</RowHeader>
            <Cell>{ACCOUNT_KIND_LABEL[account.kind]}</Cell>
            <Cell>{account.currency}</Cell>
            <Cell align="end">
              <MoneyText money={{ amount: account.balance, currency: account.currency }} />
            </Cell>
          </TableRow>
        ))}
      </TableBody>
    </DataTable>
  )
}
