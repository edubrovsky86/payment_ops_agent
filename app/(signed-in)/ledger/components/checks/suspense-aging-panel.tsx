import { SectionResultType, type SectionResult } from '../../../../api-client/settle-call'
import type { SuspenseAgingResponse } from '../../../../../contract/api/ledger-api'
import { EmptyState } from '../../../../components/states/empty-state'
import { ErrorState } from '../../../../components/states/error-state'
import { formatTimestamp } from '../../../../components/labels/format-time'
import { RAIL_LABEL } from '../../../../components/labels/ledger-labels'
import { MoneyText } from '../../../../components/money-text'
import {
  Cell,
  ColumnHeader,
  DataTable,
  RowHeader,
  TableBody,
  TableHead,
  TableRow,
} from '../../../../components/ui/data-table'
import { Panel } from '../../../../components/ui/panel'
import { hasOpenSuspense, paymentCountText, SUSPENSE_AGE_BUCKET_LABEL, suspenseRow } from './ledger-checks'
import { SuspenseAgeBucket } from '../../../../../contract/api/ledger-api'

function SuspenseAgingTable({ aging }: { aging: SuspenseAgingResponse }) {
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

/** Open suspense per rail, by how long the money has sat there. Each rail is in its own currency. */
export function SuspenseAgingPanel({ result }: { result: SectionResult<SuspenseAgingResponse> }) {
  return (
    <Panel title="Suspense by age">
      {result.type === SectionResultType.Failed ? (
        <ErrorState role="alert" message={result.message} />
      ) : hasOpenSuspense(result.value) ? (
        <SuspenseAgingTable aging={result.value} />
      ) : (
        <EmptyState message="Nothing in suspense: every failed or returned payment has been resolved." />
      )}
    </Panel>
  )
}
