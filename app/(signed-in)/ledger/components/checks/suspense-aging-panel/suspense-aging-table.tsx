import { formatTimestamp } from '../../../../../components/labels/format-time'
import { RAIL_LABEL } from '../../../../../components/labels/ledger-labels'
import { MoneyText } from '../../../../../components/money-text'
import { Cell } from '../../../../../components/ui/data-table/cell'
import { ColumnHeader } from '../../../../../components/ui/data-table/column-header'
import { DataTable } from '../../../../../components/ui/data-table/data-table'
import { RowHeader } from '../../../../../components/ui/data-table/row-header'
import { TableBody } from '../../../../../components/ui/data-table/table-body'
import { TableHead } from '../../../../../components/ui/data-table/table-head'
import { TableRow } from '../../../../../components/ui/data-table/table-row'
import { paymentCountText, SUSPENSE_AGE_BUCKET_LABEL, suspenseRow } from '../ledger-checks'
import { SuspenseAgeBucket } from '../../../../../../contract/api/ledger-api.types'

import type { SuspenseAgingResponse } from '../../../../../../contract/api/ledger-api.types'

export function SuspenseAgingTable({ aging }: { aging: SuspenseAgingResponse }) {
  return (
    <>
      <p className="mb-3 text-sm text-muted">Ages as of {formatTimestamp(aging.asOf)}.</p>
      <DataTable caption="Suspense by age">
        <TableHead>
          <ColumnHeader>Rail</ColumnHeader>
          {Object.values(SuspenseAgeBucket).map((bucket) => (
            <ColumnHeader key={bucket} align="end">
              {SUSPENSE_AGE_BUCKET_LABEL[bucket]}
            </ColumnHeader>
          ))}
          <ColumnHeader align="end">Total</ColumnHeader>
        </TableHead>
        <TableBody>
          {aging.rails.map((rail) => {
            const row = suspenseRow(rail)

            return (
              <TableRow key={rail.rail}>
                <RowHeader>
                  {RAIL_LABEL[rail.rail]} ({rail.currency})
                </RowHeader>
                {row.cells.map((cell) => (
                  <Cell key={cell.bucket} align="end">
                    <MoneyText money={{ amount: cell.amount, currency: rail.currency }} />
                    <span className="block text-sm text-muted">{paymentCountText(cell.count)}</span>
                  </Cell>
                ))}
                <Cell align="end">
                  <MoneyText money={{ amount: row.total.amount, currency: rail.currency }} />
                  <span className="block text-sm text-muted">{paymentCountText(row.total.count)}</span>
                </Cell>
              </TableRow>
            )
          })}
        </TableBody>
      </DataTable>
    </>
  )
}
