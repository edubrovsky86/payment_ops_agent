import { formatTimestamp } from '../../../../../components/labels/format-time'
import { RAIL_LABEL } from '../../../../../components/labels/ledger-labels'
import { MoneyText } from '../../../../../components/money-text'
import { Badge } from '../../../../../components/ui/badge'
import { Cell } from '../../../../../components/ui/data-table/cell'
import { ColumnHeader } from '../../../../../components/ui/data-table/column-header'
import { DataTable } from '../../../../../components/ui/data-table/data-table'
import { RowHeader } from '../../../../../components/ui/data-table/row-header'
import { TableBody } from '../../../../../components/ui/data-table/table-body'
import { TableHead } from '../../../../../components/ui/data-table/table-head'
import { TableRow } from '../../../../../components/ui/data-table/table-row'
import {
  breakSummary,
  countBreaks,
  countChecks,
  isReconciled,
  paymentCountText,
  RECONCILIATION_CHECK_LABEL,
} from '../ledger-checks'
import { cn } from '../../../../../components/ui/class-names'

import type { ReconciliationResponse } from '../../../../../../contract/api/ledger-api.types'

export function ReconciliationTable({ reconciliation }: { reconciliation: ReconciliationResponse }) {
  const breaks = countBreaks(reconciliation)
  const checks = countChecks(reconciliation)

  // One line when everything reconciles; the checks open on their own when one shows a difference.
  return (
    <details open={breaks > 0}>
      <summary className={cn('cursor-pointer font-semibold', breaks === 0 ? 'text-success-fg' : 'text-danger-fg')}>
        {breakSummary(breaks, checks)} as of {formatTimestamp(reconciliation.asOf)}.
      </summary>
      <div className="mt-3">
        <DataTable caption="Settlement reconciliation">
          <TableHead>
            <ColumnHeader>Check</ColumnHeader>
            <ColumnHeader>Rail</ColumnHeader>
            <ColumnHeader>Account</ColumnHeader>
            <ColumnHeader align="end">Ledger balance</ColumnHeader>
            <ColumnHeader align="end">Payments</ColumnHeader>
            <ColumnHeader align="end">Difference</ColumnHeader>
            <ColumnHeader>Status</ColumnHeader>
          </TableHead>
          <TableBody>
            {reconciliation.rails.flatMap((rail) =>
              rail.lines.map((line) => (
                <TableRow key={`${rail.rail}:${line.check}`}>
                  <RowHeader>{RECONCILIATION_CHECK_LABEL[line.check]}</RowHeader>
                  <Cell>{RAIL_LABEL[rail.rail]}</Cell>
                  <Cell>{line.accountName}</Cell>
                  <Cell align="end">
                    <MoneyText money={{ amount: line.ledgerBalance, currency: rail.currency }} />
                  </Cell>
                  <Cell align="end">
                    <MoneyText money={{ amount: line.paymentTotal, currency: rail.currency }} />
                    <span className="block text-sm text-muted">{paymentCountText(line.paymentCount)}</span>
                  </Cell>
                  <Cell align="end">
                    <MoneyText money={{ amount: line.difference, currency: rail.currency }} />
                  </Cell>
                  <Cell>
                    {isReconciled(line) ? (
                      <Badge tone="success">Reconciled</Badge>
                    ) : (
                      <Badge tone="danger">Difference</Badge>
                    )}
                  </Cell>
                </TableRow>
              )),
            )}
          </TableBody>
        </DataTable>
      </div>
    </details>
  )
}
