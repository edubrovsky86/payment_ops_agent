import { Cell } from '../../../../components/ui/data-table/Cell'
import { ColumnHeader } from '../../../../components/ui/data-table/ColumnHeader'
import { DataTable } from '../../../../components/ui/data-table/DataTable'
import { RowHeader } from '../../../../components/ui/data-table/RowHeader'
import { TableBody } from '../../../../components/ui/data-table/TableBody'
import { TableHead } from '../../../../components/ui/data-table/TableHead'
import { TableRow } from '../../../../components/ui/data-table/TableRow'
import { SURFACE_CLASS } from '../../../../components/ui/Panel'
import { EVAL_COLUMN_HEADING } from './evalResultLabels.consts'
import { buildScoreRows } from './evalScoreRows'
import { HardGateBadge } from './HardGateBadge'

import { EvalFixtureSet, EvalScenario } from '../../../../../contract/api/evalApi'

import type { EvalRun } from '../../../../../contract/api/evalApi'

/**
 * The two configurations side by side: the scores, the per-category results, cost and, on the gated main set, the
 * hard gates. The hard set is not gated, so it shows no gate row.
 */
export function EvalScoreTable({ run }: { run: EvalRun }) {
  return (
    <DataTable caption="Scores of rules only and of rules plus agent" scrollClassName={SURFACE_CLASS}>
      <TableHead>
        <ColumnHeader>Metric</ColumnHeader>
        <ColumnHeader>{EVAL_COLUMN_HEADING.rulesOnly}</ColumnHeader>
        <ColumnHeader>
          {run.scenario === EvalScenario.Real
            ? EVAL_COLUMN_HEADING.rulesAndAgentReal
            : EVAL_COLUMN_HEADING.rulesAndAgentScripted}
        </ColumnHeader>
      </TableHead>
      <TableBody>
        {buildScoreRows(run).map((row) => (
          <TableRow key={row.label}>
            <RowHeader>{row.label}</RowHeader>
            <Cell>{row.rulesOnly}</Cell>
            <Cell>{row.rulesAndAgent}</Cell>
          </TableRow>
        ))}
        {run.fixtureSet === EvalFixtureSet.Main ? (
          <TableRow>
            <RowHeader>Hard gates</RowHeader>
            <Cell>
              <HardGateBadge passed={run.rulesOnly.hardGatesPassed} />
            </Cell>
            <Cell>
              <HardGateBadge passed={run.rulesAndAgent.hardGatesPassed} />
            </Cell>
          </TableRow>
        ) : null}
      </TableBody>
    </DataTable>
  )
}
