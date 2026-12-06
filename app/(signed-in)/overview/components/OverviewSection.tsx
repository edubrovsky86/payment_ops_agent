import { getCurrentSession, getServerApiClient } from '../../../api-client/serverApiClient'
import { settleCall, SectionResultType } from '../../../api-client/settleCall'
import { ErrorState } from '../../../components/states/ErrorState'
import { OverviewPanels } from './overview-panels/OverviewPanels'

/** Loads the overview and the session in parallel, then shows the panels or the error state. */
export async function OverviewSection() {
  const [session, overview] = await Promise.all([
    getCurrentSession(),
    settleCall(async () => (await getServerApiClient()).getOverview()),
  ])

  if (overview.type === SectionResultType.Failed) return <ErrorState role="alert" message={overview.message} />

  return <OverviewPanels overview={overview.value} role={session.role} />
}
