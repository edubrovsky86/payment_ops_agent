import type { AccountView } from '../../../../contract/api/ledger-api'
import { ACCOUNT_KIND_LABEL, ledgerAccountName } from '../../../components/labels/ledger-labels'
import { MoneyText } from '../../../components/money-text'
import {
  Cell,
  ColumnHeader,
  DataTable,
  RowHeader,
  TableBody,
  TableHead,
  TableRow,
} from '../../../components/ui/data-table'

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
