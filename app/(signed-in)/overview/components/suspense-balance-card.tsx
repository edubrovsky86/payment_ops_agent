import type { OverviewResponse } from '../../../../contract/api/overview-api.types'
import { MoneyText } from '../../../components/money-text'
import { RAIL_LABEL } from '../../../components/labels/ledger-labels'
import { cn } from '../../../components/ui/class-names'
import { SURFACE_CLASS } from '../../../components/ui/panel'

/** The suspense balance of one rail. On a phone the figure is a step smaller, so a USDC amount (6 decimals) fits. */
export function SuspenseBalanceCard({ entry }: { entry: OverviewResponse['suspense'][number] }) {
  return (
    <div className={cn(SURFACE_CLASS, 'flex flex-col gap-1 sm:box-content sm:min-w-56')}>
      <span className="text-sm text-muted">
        {RAIL_LABEL[entry.rail]} suspense ({entry.currency})
      </span>
      <strong className="text-lg sm:text-xl">
        <MoneyText money={{ amount: entry.balance, currency: entry.currency }} />
      </strong>
    </div>
  )
}
