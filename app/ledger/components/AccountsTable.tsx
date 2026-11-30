import type { AccountView } from '../../../src/api-contract'
import { ACCOUNT_KIND_LABEL } from '../../components/ledgerLabels'
import { MoneyText } from '../../components/MoneyText'
import styles from '../../components/DataTable.module.css'
import { accountDisplayName } from '../accountLabels'

/** Every account with its balance, summed from the ledger entries. */
export function AccountsTable({ accounts }: { accounts: readonly AccountView[] }) {
  return (
    <table className={styles.table}>
      <caption className={styles.caption}>Accounts</caption>
      <thead>
        <tr>
          <th scope="col">Account</th>
          <th scope="col">Kind</th>
          <th scope="col">Currency</th>
          <th scope="col" className={styles.amount}>
            Balance
          </th>
        </tr>
      </thead>
      <tbody>
        {accounts.map((account) => (
          <tr key={account.id}>
            <th scope="row">{accountDisplayName(account.name)}</th>
            <td>{ACCOUNT_KIND_LABEL[account.kind]}</td>
            <td>{account.currency}</td>
            <td className={styles.amount}>
              <MoneyText money={{ amount: account.balance, currency: account.currency }} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
