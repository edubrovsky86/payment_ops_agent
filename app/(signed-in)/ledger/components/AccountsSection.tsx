import { getServerApiClient } from '../../../api-client/serverApiClient'
import { settleCall, SectionResultType } from '../../../api-client/settleCall'
import { EmptyState } from '../../../components/states/EmptyState'
import { ErrorState } from '../../../components/states/ErrorState'
import { Panel } from '../../../components/ui/Panel'
import { AccountsTable } from './accounts-table/AccountsTable'

const TITLE = 'Accounts'
const NO_ACCOUNTS = 'No accounts yet.'

/** Loads the accounts and their balances. */
export async function AccountsSection() {
  const result = await settleCall(async () => (await getServerApiClient()).getAccounts())

  const content =
    result.type === SectionResultType.Failed ? (
      <ErrorState role="alert" message={result.message} />
    ) : result.value.accounts.length === 0 ? (
      <EmptyState message={NO_ACCOUNTS} />
    ) : (
      <AccountsTable accounts={result.value.accounts} />
    )

  return <Panel title={TITLE}>{content}</Panel>
}
