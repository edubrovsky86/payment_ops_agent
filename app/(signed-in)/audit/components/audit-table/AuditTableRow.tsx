import Link from 'next/link'

import type { AuditRow } from '../../../../../contract/api/auditApi.types'
import { formatTimestamp } from '../../../../components/labels/formatTime'
import {
  AUDIT_DECISION_LABEL,
  FIX_ACTION_LABEL,
  auditActorText,
  auditEventText,
} from '../../../../components/labels/caseLabels'
import { Cell } from '../../../../components/ui/data-table/Cell'
import { TableRow } from '../../../../components/ui/data-table/TableRow'

/** Shown in a cell the event has no value for: no case, or no fix. */
const NO_VALUE = '-'

/** One audit event. Its payment links to the case when the event belongs to one. */
export function AuditTableRow({ row }: { row: AuditRow }) {
  const time = formatTimestamp(row.at)
  const caseHref = row.caseId ? `/cases/${encodeURIComponent(row.caseId)}` : null
  const paymentText = row.paymentReference ?? row.caseId
  const actor = auditActorText(row.actor)
  const event = auditEventText(row.event)
  const action = row.action ? FIX_ACTION_LABEL[row.action] : NO_VALUE
  const decision = AUDIT_DECISION_LABEL[row.decision]

  const payment = caseHref ? (
    <Link href={caseHref} className="font-mono whitespace-nowrap">
      {paymentText}
    </Link>
  ) : (
    NO_VALUE
  )

  return (
    <TableRow>
      <Cell>{time}</Cell>
      <Cell>{payment}</Cell>
      <Cell>{actor}</Cell>
      <Cell>{event}</Cell>
      <Cell>{action}</Cell>
      <Cell>{decision}</Cell>
      <Cell>{row.reason}</Cell>
    </TableRow>
  )
}
