import type { OverviewResponse } from '../../../../contract/api/overviewApi.types'
import { MoneyText } from '../../../components/MoneyText'
import { RAIL_LABEL } from '../../../components/labels/ledgerLabels'
import { cn } from '../../../components/ui/classNames'
import { SURFACE_CLASS } from '../../../components/ui/Panel'

/** The suspense balance of one rail. On a phone the figure is a step smaller, so a USDC amount (6 decimals) fits. */
export function SuspenseBalanceCard({ entry }: { entry: OverviewResponse['suspense'][number] }) {
  const title = `${RAIL_LABEL[entry.rail]} suspense (${entry.currency})`
  const money = { amount: entry.balance, currency: entry.currency }

  return (
    <div className={cn(SURFACE_CLASS, 'flex flex-col gap-1 sm:box-content sm:min-w-56')}>
      <span className="text-sm text-muted">{title}</span>
      <strong className="text-lg sm:text-xl">
        <MoneyText money={money} />
      </strong>
    </div>
  )
}
