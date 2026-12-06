import { DataTable } from '../../../../../components/ui/data-table/DataTable'
import { TableBody } from '../../../../../components/ui/data-table/TableBody'
import { SURFACE_CLASS } from '../../../../../components/ui/Panel'
import { buildScoreRows } from '../evalScoreRows'
import { EvalScoreTableRow } from './EvalScoreTableRow'
import { EvalScoreTableHead } from './EvalScoreTableHead'
import { HardGateRow } from './HardGateRow'

import { EvalFixtureSet } from '../../../../../../contract/api/evalApi'

import type { EvalRun } from '../../../../../../contract/api/evalApi'

const CAPTION = 'Scores of rules only and of rules plus agent'

/**
 * The two configurations side by side: the scores, the per-category results, cost and, on the gated main set, the
 * hard gates. The hard set is not gated, so it shows no gate row.
 */
export function EvalScoreTable({ run }: { run: EvalRun }) {
  const rows = buildScoreRows(run)
  const gated = run.fixtureSet === EvalFixtureSet.Main

  const hardGateRow = gated ? <HardGateRow run={run} /> : null

  return (
    <DataTable caption={CAPTION} scrollClassName={SURFACE_CLASS}>
      <EvalScoreTableHead scenario={run.scenario} />
      <TableBody>
        {rows.map((row) => (
          <EvalScoreTableRow key={row.label} row={row} />
        ))}
        {hardGateRow}
      </TableBody>
    </DataTable>
  )
}
