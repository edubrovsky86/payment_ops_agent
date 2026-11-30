import { formatMoney } from '../../src/money/formatMoney'
import { type Money } from '../../src/money/money'
import styles from './MoneyText.module.css'

/** An amount shown with the one money formatting function: integer minor units, never a JS number. */
export function MoneyText({ money }: { money: Money }) {
  return <span className={styles.money}>{formatMoney(money)}</span>
}
