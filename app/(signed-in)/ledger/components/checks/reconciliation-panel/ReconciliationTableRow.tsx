import type { RailReconciliation, ReconciliationLine } from '../../../../../../contract/api/ledgerApi.types'
import { RAIL_LABEL } from '../../../../../components/labels/ledgerLabels'
import { MoneyText } from '../../../../../components/MoneyText'
import { Badge } from '../../../../../components/ui/Badge'
import { Cell } from '../../../../../components/ui/data-table/Cell'
import { RowHeader } from '../../../../../components/ui/data-table/RowHeader'
import { TableRow } from '../../../../../components/ui/data-table/TableRow'
import { isReconciled, RECONCILIATION_CHECK_LABEL } from '../ledgerChecks'
import { MoneyCountCell } from '../MoneyCountCell'

const RECONCILED = 'Reconciled'
const DIFFERENCE = 'Difference'

/** One check of one rail: the ledger balance, the payments that should account for it, and the difference. */
export function ReconciliationTableRow({ rail, line }: { rail: RailReconciliation; line: ReconciliationLine }) {
  const check = RECONCILIATION_CHECK_LABEL[line.check]
  const railName = RAIL_LABEL[rail.rail]
  const ledgerBalance = { amount: line.ledgerBalance, currency: rail.currency }
  const difference = { amount: line.difference, currency: rail.currency }
  const reconciled = isReconciled(line)

  const statusBadge = reconciled ? (
    <Badge tone="success">{RECONCILED}</Badge>
  ) : (
    <Badge tone="danger">{DIFFERENCE}</Badge>
  )

  return (
    <TableRow>
      <RowHeader>{check}</RowHeader>
      <Cell>{railName}</Cell>
      <Cell>{line.accountName}</Cell>
      <Cell align="end">
        <MoneyText money={ledgerBalance} />
      </Cell>
      <MoneyCountCell amount={line.paymentTotal} currency={rail.currency} count={line.paymentCount} />
      <Cell align="end">
        <MoneyText money={difference} />
      </Cell>
      <Cell>{statusBadge}</Cell>
    </TableRow>
  )
}
