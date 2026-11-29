import { getServerApiClient } from '../../api-client/serverApiClient'
import { EmptyState } from '../../components/EmptyState'
import type { CaseListQuery } from '../../../src/types'
import { CaseTable } from './CaseTable'
import styles from './CaseQueueSection.module.css'

/** Loads the case queue and renders it, with an empty state and a note about hidden compliance cases. */
export async function CaseQueueSection({ filters }: { filters: CaseListQuery }) {
  const { cases, hiddenComplianceCount } = await (await getServerApiClient()).listCases(filters)
  return (
    <>
      {cases.length === 0 ? (
        <EmptyState message="No cases match these filters." />
      ) : (
        <CaseTable cases={cases} now={new Date()} />
      )}
      {hiddenComplianceCount > 0 ? (
        <p className={styles.note}>{hiddenComplianceCount} cases with compliance are not shown for your role.</p>
      ) : null}
    </>
  )
}
