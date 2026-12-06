import { formatMoney, type Money } from '../../contract/money/money'

/** An amount shown with the one money formatting function: integer minor units, never a JS number. */
export function MoneyText({ money }: { money: Money }) {
  return <span className="font-mono whitespace-nowrap tabular-nums">{formatMoney(money)}</span>
}
