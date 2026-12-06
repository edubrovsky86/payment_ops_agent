import Link from 'next/link'

import type { CaseSummary } from '../../../../../contract/api/caseListApi.types'
import type { CaseStatus } from '../../../../../contract/cases/caseEnums.consts'
import { caseHref } from '../../caseFilters'
import { formatAge } from '../../../../components/labels/formatTime'
import { reasonCodeText, ROUTE_LABEL } from '../../../../components/labels/caseLabels'
import { RAIL_LABEL } from '../../../../components/labels/ledgerLabels'
import { MoneyText } from '../../../../components/MoneyText'
import { Cell } from '../../../../components/ui/data-table/Cell'
import { ColumnHeader } from '../../../../components/ui/data-table/ColumnHeader'
import { DataTable } from '../../../../components/ui/data-table/DataTable'
import { RowHeader } from '../../../../components/ui/data-table/RowHeader'
import { TableBody } from '../../../../components/ui/data-table/TableBody'
import { TableHead } from '../../../../components/ui/data-table/TableHead'
import { TableRow } from '../../../../components/ui/data-table/TableRow'
import { StatusBadge } from '../../../../components/StatusBadge'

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
