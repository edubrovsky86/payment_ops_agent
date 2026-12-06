import { formatTimestamp } from '../../../../../components/labels/formatTime'
import { RAIL_LABEL } from '../../../../../components/labels/ledgerLabels'
import { MoneyText } from '../../../../../components/MoneyText'
import { Cell } from '../../../../../components/ui/data-table/Cell'
import { ColumnHeader } from '../../../../../components/ui/data-table/ColumnHeader'
import { DataTable } from '../../../../../components/ui/data-table/DataTable'
import { RowHeader } from '../../../../../components/ui/data-table/RowHeader'
import { TableBody } from '../../../../../components/ui/data-table/TableBody'
import { TableHead } from '../../../../../components/ui/data-table/TableHead'
import { TableRow } from '../../../../../components/ui/data-table/TableRow'
import { paymentCountText, SUSPENSE_AGE_BUCKET_LABEL, suspenseRow } from '../ledgerChecks'
import { SuspenseAgeBucket } from '../../../../../../contract/api/ledgerApi.types'

import type { SuspenseAgingResponse } from '../../../../../../contract/api/ledgerApi.types'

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
