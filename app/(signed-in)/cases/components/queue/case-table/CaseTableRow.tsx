import Link from 'next/link'

import type { CaseSummary } from '../../../../../../contract/api/caseListApi.types'
import type { CaseStatus } from '../../../../../../contract/cases/caseEnums.consts'
import { caseHref } from '../../../caseFilters'
import { formatAge } from '../../../../../components/labels/formatTime'
import { reasonCodeText, ROUTE_LABEL } from '../../../../../components/labels/caseLabels'
import { RAIL_LABEL } from '../../../../../components/labels/ledgerLabels'
import { MoneyText } from '../../../../../components/MoneyText'
import { Cell } from '../../../../../components/ui/data-table/Cell'
import { RowHeader } from '../../../../../components/ui/data-table/RowHeader'
import { TableRow } from '../../../../../components/ui/data-table/TableRow'
import { StatusBadge } from '../../../../../components/StatusBadge'

/** Props of `CaseTableRow`. `status` is the queue's tab, kept in the case link. */
interface CaseTableRowProps {
  readonly row: CaseSummary
  readonly status: CaseStatus
  readonly now: Date
}

/** Shown when the case has no reason code. */
const NO_VALUE = '-'

/** One case: its reference linked to the case, rail, amount, reason, route, status and age. */
export function CaseTableRow({ row, status, now }: CaseTableRowProps) {
  const href = caseHref(row.id, status)
  const rail = RAIL_LABEL[row.rail]
  const amount = { amount: row.amount, currency: row.currency }
  const reason = row.reasonCode ? reasonCodeText(row.reasonCode) : NO_VALUE
  const route = ROUTE_LABEL[row.route]
  const age = formatAge(row.createdAt, now)

  return (
    <TableRow>
      <RowHeader>
        <Link href={href}>{row.reference}</Link>
      </RowHeader>
      <Cell>{rail}</Cell>
      <Cell align="end">
        <MoneyText money={amount} />
      </Cell>
      <Cell>{reason}</Cell>
      <Cell>{route}</Cell>
      <Cell>
        <StatusBadge status={row.status} />
      </Cell>
      <Cell>{age}</Cell>
    </TableRow>
  )
}
