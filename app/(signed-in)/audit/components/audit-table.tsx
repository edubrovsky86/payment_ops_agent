import Link from 'next/link'

import type { AuditRow } from '../../../../contract/api/audit-api'
import { formatTimestamp } from '../../../components/labels/format-time'
import {
  AUDIT_DECISION_LABEL,
  FIX_ACTION_LABEL,
  auditActorText,
  auditEventText,
} from '../../../components/labels/case-labels'
import { Cell, ColumnHeader, DataTable, TableBody, TableHead, TableRow } from '../../../components/ui/data-table'

/** Gateway decisions and case events, newest first: who did what, to which payment. A row links back to its case. */
export function AuditTable({ rows }: { rows: readonly AuditRow[] }) {
  return (
    <DataTable caption="Audit log">
      <TableHead>
        <ColumnHeader>Time</ColumnHeader>
        <ColumnHeader>Payment</ColumnHeader>
        <ColumnHeader>Who</ColumnHeader>
        <ColumnHeader>Event</ColumnHeader>
        <ColumnHeader>Action</ColumnHeader>
        <ColumnHeader>Decision</ColumnHeader>
        <ColumnHeader>Reason</ColumnHeader>
      </TableHead>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <Cell>{formatTimestamp(row.at)}</Cell>
            <Cell>
              {row.caseId ? (
                <Link href={`/cases/${encodeURIComponent(row.caseId)}`} className="font-mono whitespace-nowrap">
                  {row.paymentReference ?? row.caseId}
                </Link>
              ) : (
                '-'
              )}
            </Cell>
            <Cell>{auditActorText(row.actor)}</Cell>
            <Cell>{auditEventText(row.event)}</Cell>
            <Cell>{row.action ? FIX_ACTION_LABEL[row.action] : '-'}</Cell>
            <Cell>{AUDIT_DECISION_LABEL[row.decision]}</Cell>
            <Cell>{row.reason}</Cell>
          </TableRow>
        ))}
      </TableBody>
    </DataTable>
  )
}
