import { getServerApiClient } from '../../../api-client/server-api-client'
import { settleCall, SectionResultType } from '../../../api-client/settle-call'
import { EmptyState } from '../../../components/states/empty-state'
import { ErrorState } from '../../../components/states/error-state'
import { Panel } from '../../../components/ui/panel'
import { AccountsTable } from './accounts-table'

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
