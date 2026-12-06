import type { AccountView } from '../../../../../contract/api/ledgerApi.types'
import { DataTable } from '../../../../components/ui/dataTable/DataTable'
import { TableBody } from '../../../../components/ui/dataTable/TableBody'
import { AccountsTableHead } from './AccountsTableHead'
import { AccountsTableRow } from './AccountsTableRow'

const CAPTION = 'Accounts'

/** Every account with its balance, summed from the ledger entries. */
export function AccountsTable({ accounts }: { accounts: readonly AccountView[] }) {
  return (
    <DataTable caption={CAPTION}>
      <AccountsTableHead />
      <TableBody>
        {accounts.map((account) => (
          <AccountsTableRow key={account.id} account={account} />
        ))}
      </TableBody>
    </DataTable>
  )
}
