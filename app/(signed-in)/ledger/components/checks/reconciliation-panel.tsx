import { SectionResultType, type SectionResult } from '../../../../api-client/settle-call'
import type { ReconciliationResponse } from '../../../../../contract/api/ledger-api'
import { EmptyState } from '../../../../components/states/empty-state'
import { ErrorState } from '../../../../components/states/error-state'
import { formatTimestamp } from '../../../../components/labels/format-time'
import { RAIL_LABEL } from '../../../../components/labels/ledger-labels'
import { MoneyText } from '../../../../components/money-text'
import { Badge } from '../../../../components/ui/badge'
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
import {
  breakSummary,
  countBreaks,
  countChecks,
  isReconciled,
  paymentCountText,
  RECONCILIATION_CHECK_LABEL,
} from './ledger-checks'
import { cn } from '../../../../components/ui/class-names'

function ReconciliationTable({ reconciliation }: { reconciliation: ReconciliationResponse }) {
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

/**
 * Each rail's holds, settlement and suspense balances against the payments that should account for them. A
 * difference is the ledger balance minus the payments; zero means reconciled.
 */
export function ReconciliationPanel({ result }: { result: SectionResult<ReconciliationResponse> }) {
  return (
    <Panel title="Settlement reconciliation">
      {result.type === SectionResultType.Failed ? (
        <ErrorState role="alert" message={result.message} />
      ) : result.value.rails.length === 0 ? (
        <EmptyState message="No rails to reconcile." />
      ) : (
        <ReconciliationTable reconciliation={result.value} />
      )}
    </Panel>
  )
}
