import type { OverviewResponse } from '../../../src/api-contract'
import { MoneyText } from '../../components/MoneyText'
import { RAIL_LABEL } from '../../components/ledgerLabels'
import styles from './SuspenseBalanceCard.module.css'

/** The suspense balance of one rail. */
export function SuspenseBalanceCard({ entry }: { entry: OverviewResponse['suspense'][number] }) {
  return (
    <div className={styles.card}>
      <span className={styles.label}>
        {RAIL_LABEL[entry.rail]} suspense ({entry.currency})
      </span>
      <strong className={styles.balance}>
        <MoneyText money={{ amount: entry.balance, currency: entry.currency }} />
      </strong>
    </div>
  )
}
