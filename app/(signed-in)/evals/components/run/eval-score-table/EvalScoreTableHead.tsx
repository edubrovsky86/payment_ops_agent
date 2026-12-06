import { ColumnHeader } from '../../../../../components/ui/data-table/ColumnHeader'
import { TableHead } from '../../../../../components/ui/data-table/TableHead'
import { EVAL_COLUMN_HEADING } from '../evalResultLabels.consts'

import { EvalScenario } from '../../../../../../contract/api/evalApi'

const METRIC = 'Metric'

/** The metric column, then rules only, then rules plus agent named for the model that answered. */
export function EvalScoreTableHead({ scenario }: { scenario: EvalScenario }) {
  const agentHeading =
    scenario === EvalScenario.Real ? EVAL_COLUMN_HEADING.rulesAndAgentReal : EVAL_COLUMN_HEADING.rulesAndAgentScripted

  return (
    <TableHead>
      <ColumnHeader>{METRIC}</ColumnHeader>
      <ColumnHeader>{EVAL_COLUMN_HEADING.rulesOnly}</ColumnHeader>
      <ColumnHeader>{agentHeading}</ColumnHeader>
    </TableHead>
  )
}
