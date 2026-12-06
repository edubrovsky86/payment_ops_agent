import type { RailSuspenseAging } from '../../../../../../contract/api/ledgerApi.types'
import { RAIL_LABEL } from '../../../../../components/labels/ledgerLabels'
import { RowHeader } from '../../../../../components/ui/data-table/RowHeader'
import { TableRow } from '../../../../../components/ui/data-table/TableRow'
import { suspenseRow } from '../ledgerChecks'
import { MoneyCountCell } from '../MoneyCountCell'

/** One rail's open suspense in each age bucket, then its total, each with its payment count. */
export function SuspenseAgingTableRow({ rail }: { rail: RailSuspenseAging }) {
  const row = suspenseRow(rail)
  const railName = `${RAIL_LABEL[rail.rail]} (${rail.currency})`

  return (
    <TableRow>
      <RowHeader>{railName}</RowHeader>
      {row.cells.map((cell) => (
        <MoneyCountCell key={cell.bucket} amount={cell.amount} currency={rail.currency} count={cell.count} />
      ))}
      <MoneyCountCell amount={row.total.amount} currency={rail.currency} count={row.total.count} />
    </TableRow>
  )
}
