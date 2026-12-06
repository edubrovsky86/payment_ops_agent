import type { Currency } from '../../../../../contract/money/currency'
import type { MinorUnits } from '../../../../../contract/money/minorUnits'
import { MoneyText } from '../../../../components/MoneyText'
import { Cell } from '../../../../components/ui/data-table/Cell'
import { paymentCountText } from './ledgerChecks'

/** Props of `MoneyCountCell`: an amount in minor units of its currency, and how many payments make it up. */
interface MoneyCountCellProps {
  readonly amount: MinorUnits
  readonly currency: Currency
  readonly count: number
}

/** An amount with, under it, how many payments make it up. Right-aligned like the other amounts. */
export function MoneyCountCell({ amount, currency, count }: MoneyCountCellProps) {
  const money = { amount, currency }
  const payments = paymentCountText(count)

  return (
    <Cell align="end">
      <MoneyText money={money} />
      <span className="block text-sm text-muted">{payments}</span>
    </Cell>
  )
}
