import type { AccountView } from '../../../../../contract/api/ledgerApi.types'
import { ACCOUNT_KIND_LABEL, ledgerAccountName } from '../../../../components/labels/ledgerLabels'
import { MoneyText } from '../../../../components/MoneyText'
import { Cell } from '../../../../components/ui/data-table/Cell'
import { RowHeader } from '../../../../components/ui/data-table/RowHeader'
import { TableRow } from '../../../../components/ui/data-table/TableRow'

/** One account, its kind, currency and balance. */
export function AccountsTableRow({ account }: { account: AccountView }) {
  const name = ledgerAccountName(account.id, account.name)
  const kind = ACCOUNT_KIND_LABEL[account.kind]
  const balance = { amount: account.balance, currency: account.currency }

  return (
    <TableRow>
      <RowHeader>{name}</RowHeader>
      <Cell>{kind}</Cell>
      <Cell>{account.currency}</Cell>
      <Cell align="end">
        <MoneyText money={balance} />
      </Cell>
    </TableRow>
  )
}
