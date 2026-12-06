import { Cell } from '../../../../../components/ui/data-table/Cell'
import { RowHeader } from '../../../../../components/ui/data-table/RowHeader'
import { TableRow } from '../../../../../components/ui/data-table/TableRow'

import type { EvalScoreRow } from '../evalScoreRows'

/** One metric for both configurations. */
export function EvalScoreTableRow({ row }: { row: EvalScoreRow }) {
  return (
    <TableRow>
      <RowHeader>{row.label}</RowHeader>
      <Cell>{row.rulesOnly}</Cell>
      <Cell>{row.rulesAndAgent}</Cell>
    </TableRow>
  )
}
