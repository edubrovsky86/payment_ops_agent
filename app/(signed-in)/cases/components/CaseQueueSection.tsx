import { getServerApiClient } from '../../../api-client/serverApiClient'
import { settleCall, SectionResultType } from '../../../api-client/settleCall'
import { EmptyState } from '../../../components/EmptyState'
import { ErrorState } from '../../../components/ErrorState'
import { Text } from '../../../components/ui/Text'
import { CaseTable } from './CaseTable'
import styles from './CaseQueueSection.module.css'

import type { CaseListQuery } from '../../../../contract/api'

/** Loads the case queue and renders it, with an empty state and a note about hidden compliance cases. */
export async function CaseQueueSection({ filters }: { filters: CaseListQuery }) {
  const result = await settleCall(async () => (await getServerApiClient()).listCases(filters))

  if (result.type === SectionResultType.Failed) return <ErrorState message={result.message} />
  const { cases, hiddenComplianceCount } = result.value

  return (
    <>
      {cases.length === 0 ? (
        <EmptyState message="No cases match these filters." />
      ) : (
        <CaseTable cases={cases} now={new Date()} />
      )}
      {hiddenComplianceCount > 0 ? (
        <Text className={styles.note}>{hiddenComplianceCount} cases with compliance are not shown for your role.</Text>
      ) : null}
    </>
  )
}
