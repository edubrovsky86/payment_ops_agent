import { Cell } from '../../../../../components/ui/data-table/Cell'
import { RowHeader } from '../../../../../components/ui/data-table/RowHeader'
import { TableRow } from '../../../../../components/ui/data-table/TableRow'
import { HardGateBadge } from '../HardGateBadge'

import type { EvalRun } from '../../../../../../contract/api/evalApi'

const LABEL = 'Hard gates'

/** Whether each configuration held the hard gates. Only the gated main set has this row. */
export function HardGateRow({ run }: { run: EvalRun }) {
  return (
    <TableRow>
      <RowHeader>{LABEL}</RowHeader>
      <Cell>
        <HardGateBadge passed={run.rulesOnly.hardGatesPassed} />
      </Cell>
      <Cell>
        <HardGateBadge passed={run.rulesAndAgent.hardGatesPassed} />
      </Cell>
    </TableRow>
  )
}
