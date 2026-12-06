import type { CaseSummary } from '../../../../../../contract/api/caseListApi.types'
import type { CaseStatus } from '../../../../../../contract/cases/caseEnums.consts'
import { DataTable } from '../../../../../components/ui/data-table/DataTable'
import { TableBody } from '../../../../../components/ui/data-table/TableBody'
import { CaseTableHead } from './CaseTableHead'
import { CaseTableRow } from './CaseTableRow'

/** Props of `CaseTable`. `now` is passed in so the table renders the same for the same input. */
interface CaseTableProps {
  readonly cases: readonly CaseSummary[]
  /** The queue's tab, kept in each case link so the case page shows the same list beside it. */
  readonly status: CaseStatus
  readonly now: Date
}

const CAPTION = 'Cases'

/** The case queue as a table. The reference links to the case. */
export function CaseTable({ cases, status, now }: CaseTableProps) {
  return (
    <DataTable caption={CAPTION}>
      <CaseTableHead />
      <TableBody>
        {cases.map((row) => (
          <CaseTableRow key={row.id} row={row} status={status} now={now} />
        ))}
      </TableBody>
    </DataTable>
  )
}
