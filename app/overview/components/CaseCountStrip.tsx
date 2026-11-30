import { CaseStatus } from '../../../contract/cases/caseStatus'
import { type OverviewResponse } from '../../../contract/api'
import { CASE_STATUS_LABEL } from '../../components/caseLabels'
import styles from './CaseCountStrip.module.css'

/** Number of cases in each status. */
export function CaseCountStrip({ counts }: { counts: OverviewResponse['caseCounts'] }) {
  return (
    <dl className={styles.strip} aria-label="Cases by status">
      {Object.values(CaseStatus).map((status) => (
        <div key={status} className={styles.item}>
          <dt>{CASE_STATUS_LABEL[status]}</dt>
          <dd className={styles.count}>{counts[status] ?? 0}</dd>
        </div>
      ))}
    </dl>
  )
}
