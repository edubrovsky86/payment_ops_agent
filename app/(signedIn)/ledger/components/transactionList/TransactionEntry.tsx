import type { TransactionView } from '../../../../../contract/api/ledgerApi.types'
import { accountDisplayName, ledgerAccountName, type AccountHolder } from '../../../../components/labels/ledgerLabels'
import { EntryLine } from '../EntryLine'

/** One entry of a transaction. With `customer`, that account shows by its holder's name. */
export function TransactionEntry({
  entry,
  customer,
}: {
  entry: TransactionView['entries'][number]
  customer: AccountHolder | undefined
}) {
  const account = customer
    ? accountDisplayName(entry.accountId, entry.accountName, customer)
    : ledgerAccountName(entry.accountId, entry.accountName)

  return <EntryLine account={account} money={entry} />
}
