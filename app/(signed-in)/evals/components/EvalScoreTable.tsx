import {
  Cell,
  ColumnHeader,
  DataTable,
  RowHeader,
  TableBody,
  TableHead,
  TableRow,
} from '../../../components/ui/DataTable'
import { SURFACE_CLASS } from '../../../components/ui/Panel'
import { EVAL_COLUMN_HEADING } from '../evalResultLabels'
import { buildScoreRows } from '../evalScoreRows'
import { HardGateBadge } from './HardGateBadge'

import { EvalScenario } from '../../../../contract/api'

import type { EvalRun } from '../../../../contract/api'

/** The two configurations side by side: the scores, the hard gates and the per-category results. */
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
        <TableRow>
          <RowHeader>Hard gates</RowHeader>
          <Cell>
            <HardGateBadge passed={run.rulesOnly.hardGatesPassed} />
          </Cell>
          <Cell>
            <HardGateBadge passed={run.rulesAndAgent.hardGatesPassed} />
          </Cell>
        </TableRow>
      </TableBody>
    </DataTable>
  )
}
