import Link from 'next/link'

import type { AuditRow } from '../../../src/api-contract'
import styles from '../../components/DataTable.module.css'
import { formatTimestamp } from '../../components/formatTime'
import { AUDIT_DECISION_LABEL, FIX_ACTION_LABEL } from '../../components/caseLabels'

/** Gateway decisions and case events, newest first. A row links back to its case. */
export function AuditTable({ rows }: { rows: readonly AuditRow[] }) {
  return (
    <table className={styles.table}>
      <caption className={styles.caption}>Audit log</caption>
      <thead>
        <tr>
          <th scope="col">Time</th>
          <th scope="col">Case</th>
          <th scope="col">Event</th>
          <th scope="col">Action</th>
          <th scope="col">Decision</th>
          <th scope="col">Reason</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <td>{formatTimestamp(row.at)}</td>
            <td>
              {row.caseId ? (
                <Link href={`/cases/${encodeURIComponent(row.caseId)}`}>{row.reference ?? row.caseId}</Link>
              ) : (
                '-'
              )}
            </td>
            <td>{row.event}</td>
            <td>{row.action ? FIX_ACTION_LABEL[row.action] : '-'}</td>
            <td>{AUDIT_DECISION_LABEL[row.decision]}</td>
            <td>{row.reason}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
