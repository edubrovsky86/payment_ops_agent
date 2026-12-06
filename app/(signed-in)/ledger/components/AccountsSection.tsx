import { getServerApiClient } from '../../../api-client/serverApiClient'
import { settleCall, SectionResultType } from '../../../api-client/settleCall'
import { EmptyState } from '../../../components/states/EmptyState'
import { ErrorState } from '../../../components/states/ErrorState'
import { Panel } from '../../../components/ui/Panel'
import { AccountsTable } from './AccountsTable'

/** Loads the accounts and their balances. */
export async function AccountsSection() {
  const result = await settleCall(async () => (await getServerApiClient()).getAccounts())

  return (
    <Panel title="Accounts">
      {result.type === SectionResultType.Failed ? (
        <ErrorState role="alert" message={result.message} />
      ) : result.value.accounts.length === 0 ? (
        <EmptyState message="No accounts yet." />
      ) : (
        <AccountsTable accounts={result.value.accounts} />
      )}
    </Panel>
  )
}
