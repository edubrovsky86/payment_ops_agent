import { CaseStatus } from '../../../../contract/cases/caseEnums'
import { type OverviewResponse } from '../../../../contract/api'
import { CASE_STATUS_LABEL } from '../../../components/caseLabels'
import { Description, DescriptionGroup, DescriptionList, Term } from '../../../components/ui/DescriptionList'
import styles from './CaseCountStrip.module.css'

/** Number of cases in each status. */
export function CaseCountStrip({ counts }: { counts: OverviewResponse['caseCounts'] }) {
  return (
    <DescriptionList className={styles.strip} label="Cases by status">
      {Object.values(CaseStatus).map((status) => (
        <DescriptionGroup key={status} className={styles.item}>
          <Term>{CASE_STATUS_LABEL[status]}</Term>
          <Description className={styles.count}>{counts[status] ?? 0}</Description>
        </DescriptionGroup>
      ))}
    </DescriptionList>
  )
}
