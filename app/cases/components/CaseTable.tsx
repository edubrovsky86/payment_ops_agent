import Link from 'next/link'

import type { CaseSummary } from '../../../src/api-contract'
import { formatAge } from '../../components/formatTime'
import { ROUTE_LABEL } from '../../components/caseLabels'
import { RAIL_LABEL } from '../../components/ledgerLabels'
import { MoneyText } from '../../components/MoneyText'
import { StatusBadge } from '../../components/StatusBadge'
import styles from '../../components/DataTable.module.css'

/** Props of `CaseTable`. `now` is passed in so the table renders the same for the same input. */
interface CaseTableProps {
  readonly cases: readonly CaseSummary[]
  readonly now: Date
}

/** The case queue as a table. The reference links to the case. */
export function CaseTable({ cases, now }: CaseTableProps) {
  return (
    <table className={styles.table}>
      <caption className={styles.caption}>Cases</caption>
      <thead>
        <tr>
          <th scope="col">Reference</th>
          <th scope="col">Rail</th>
          <th scope="col" className={styles.amount}>
            Amount
          </th>
          <th scope="col">Reason</th>
          <th scope="col">Route</th>
          <th scope="col">Status</th>
          <th scope="col">Age</th>
        </tr>
      </thead>
      <tbody>
        {cases.map((row) => (
          <tr key={row.id}>
            <th scope="row">
              <Link href={`/cases/${encodeURIComponent(row.id)}`}>{row.reference}</Link>
            </th>
            <td>{RAIL_LABEL[row.rail]}</td>
            <td className={styles.amount}>
              <MoneyText money={{ amount: row.amount, currency: row.currency }} />
            </td>
            <td>{row.reasonCode ?? '-'}</td>
            <td>{ROUTE_LABEL[row.route]}</td>
            <td>
              <StatusBadge status={row.status} />
            </td>
            <td>{formatAge(row.createdAt, now)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
