import { Cell } from '../../../../components/ui/data-table/cell'
import { ColumnHeader } from '../../../../components/ui/data-table/column-header'
import { DataTable } from '../../../../components/ui/data-table/data-table'
import { RowHeader } from '../../../../components/ui/data-table/row-header'
import { TableBody } from '../../../../components/ui/data-table/table-body'
import { TableHead } from '../../../../components/ui/data-table/table-head'
import { TableRow } from '../../../../components/ui/data-table/table-row'
import { SURFACE_CLASS } from '../../../../components/ui/panel'
import { EVAL_COLUMN_HEADING } from './eval-result-labels.consts'
import { buildScoreRows } from './eval-score-rows'
import { HardGateBadge } from './hard-gate-badge'

import { EvalFixtureSet, EvalScenario } from '../../../../../contract/api/eval-api'

import type { EvalRun } from '../../../../../contract/api/eval-api'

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
