import { getServerApiClient } from '../../api-client/serverApiClient'
import { settleCall, SectionResultType } from '../../api-client/settleCall'
import { ErrorState } from '../../components/ErrorState'
import { Box } from '../../components/primitives/Box'
import { Panel } from '../../components/primitives/Panel'
import { Text } from '../../components/primitives/Text'
import { hiddenComplianceCases, summarizeSuspense } from '../overviewSummary'
import { CaseCountStrip } from './CaseCountStrip'
import { DemoBatchControl } from './DemoBatchControl'
import styles from './OverviewSection.module.css'
import { SuspenseBalanceCard } from './SuspenseBalanceCard'
import { SuspenseIndicator } from './SuspenseIndicator'

/** Loads the overview: suspense balances, case counts and the demo controls. */
export async function OverviewSection() {
  const client = await getServerApiClient()
  const [session, overview] = await Promise.all([client.getSession(), settleCall(() => client.getOverview())])

  if (overview.type === SectionResultType.Failed) return <ErrorState message={overview.message} />
  const hidden = hiddenComplianceCases(overview.value, session.role)

  return (
    <>
      <Panel title="Suspense balance">
        <Box className={styles.cards}>
          {overview.value.suspense.map((entry) => (
            <SuspenseBalanceCard key={entry.rail} entry={entry} />
          ))}
        </Box>
        <SuspenseIndicator summary={summarizeSuspense(overview.value, session.role)} />
      </Panel>
      <Panel title="Cases">
        <CaseCountStrip counts={overview.value.caseCounts} />
        {hidden > 0 ? (
          <Text className={styles.note}>{hidden} cases with compliance are not shown for your role.</Text>
        ) : null}
      </Panel>
      <Panel title="Demo">
        <DemoBatchControl />
      </Panel>
    </>
  )
}
