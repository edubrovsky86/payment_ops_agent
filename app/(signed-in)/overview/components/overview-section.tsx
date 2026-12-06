import { getCurrentSession, getServerApiClient } from '../../../api-client/server-api-client'
import { settleCall, SectionResultType } from '../../../api-client/settle-call'
import { ErrorState } from '../../../components/states/error-state'
import { OverviewPanels } from './overview-panels'

/** Loads the overview and the session in parallel, then shows the panels or the error state. */
export async function OverviewSection() {
  const [session, overview] = await Promise.all([
    getCurrentSession(),
    settleCall(async () => (await getServerApiClient()).getOverview()),
  ])

  if (overview.type === SectionResultType.Failed) return <ErrorState role="alert" message={overview.message} />

  return <OverviewPanels overview={overview.value} role={session.role} />
}
