import { formatMoney, type Money } from '../../contract/money/money'
import styles from './MoneyText.module.css'
import { Text } from './primitives/Text'

/** An amount shown with the one money formatting function: integer minor units, never a JS number. */
export function MoneyText({ money }: { money: Money }) {
  return (
    <Text inline className={styles.money}>
      {formatMoney(money)}
    </Text>
  )
}
