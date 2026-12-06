import type { AccountView } from '../../../../contract/api/ledgerApi.types'
import { ACCOUNT_KIND_LABEL, ledgerAccountName } from '../../../components/labels/ledgerLabels'
import { MoneyText } from '../../../components/MoneyText'
import { Cell } from '../../../components/ui/data-table/Cell'
import { ColumnHeader } from '../../../components/ui/data-table/ColumnHeader'
import { DataTable } from '../../../components/ui/data-table/DataTable'
import { RowHeader } from '../../../components/ui/data-table/RowHeader'
import { TableBody } from '../../../components/ui/data-table/TableBody'
import { TableHead } from '../../../components/ui/data-table/TableHead'
import { TableRow } from '../../../components/ui/data-table/TableRow'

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
