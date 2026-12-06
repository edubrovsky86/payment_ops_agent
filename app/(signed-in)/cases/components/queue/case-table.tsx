import Link from 'next/link'

import type { CaseSummary } from '../../../../../contract/api/case-list-api.types'
import type { CaseStatus } from '../../../../../contract/cases/case-enums.consts'
import { caseHref } from '../../case-filters'
import { formatAge } from '../../../../components/labels/format-time'
import { reasonCodeText, ROUTE_LABEL } from '../../../../components/labels/case-labels'
import { RAIL_LABEL } from '../../../../components/labels/ledger-labels'
import { MoneyText } from '../../../../components/money-text'
import { Cell } from '../../../../components/ui/data-table/cell'
import { ColumnHeader } from '../../../../components/ui/data-table/column-header'
import { DataTable } from '../../../../components/ui/data-table/data-table'
import { RowHeader } from '../../../../components/ui/data-table/row-header'
import { TableBody } from '../../../../components/ui/data-table/table-body'
import { TableHead } from '../../../../components/ui/data-table/table-head'
import { TableRow } from '../../../../components/ui/data-table/table-row'
import { StatusBadge } from '../../../../components/status-badge'

/** Props of `CaseTable`. `now` is passed in so the table renders the same for the same input. */
interface CaseTableProps {
  readonly cases: readonly CaseSummary[]
  /** The queue's tab, kept in each case link so the case page shows the same list beside it. */
  readonly status: CaseStatus
  readonly now: Date
}

/** The case queue as a table. The reference links to the case. */
export function CaseTable({ cases, status, now }: CaseTableProps) {
  return (
    <DataTable caption="Cases">
      <TableHead>
        <ColumnHeader>Reference</ColumnHeader>
        <ColumnHeader>Rail</ColumnHeader>
        <ColumnHeader align="end">Amount</ColumnHeader>
        <ColumnHeader>Reason</ColumnHeader>
        <ColumnHeader>Route</ColumnHeader>
        <ColumnHeader>Status</ColumnHeader>
        <ColumnHeader>Age</ColumnHeader>
      </TableHead>
      <TableBody>
        {cases.map((row) => (
          <TableRow key={row.id}>
            <RowHeader>
              <Link href={caseHref(row.id, status)}>{row.reference}</Link>
            </RowHeader>
            <Cell>{RAIL_LABEL[row.rail]}</Cell>
            <Cell align="end">
              <MoneyText money={{ amount: row.amount, currency: row.currency }} />
            </Cell>
            <Cell>{row.reasonCode ? reasonCodeText(row.reasonCode) : '-'}</Cell>
            <Cell>{ROUTE_LABEL[row.route]}</Cell>
            <Cell>
              <StatusBadge status={row.status} />
            </Cell>
            <Cell>{formatAge(row.createdAt, now)}</Cell>
          </TableRow>
        ))}
      </TableBody>
    </DataTable>
  )
}
