import type { OverviewResponse } from '../../../../contract/api'
import { MoneyText } from '../../../components/MoneyText'
import { RAIL_LABEL } from '../../../components/ledgerLabels'
import { cn } from '../../../components/ui/classNames'
import { SURFACE_CLASS } from '../../../components/ui/Panel'

/** The suspense balance of one rail. */
export function SuspenseBalanceCard({ entry }: { entry: OverviewResponse['suspense'][number] }) {
  return (
    <div className={cn(SURFACE_CLASS, 'box-content flex min-w-56 flex-col gap-1')}>
      <span className="text-sm text-muted">
        {RAIL_LABEL[entry.rail]} suspense ({entry.currency})
      </span>
      <strong className="text-xl">
        <MoneyText money={{ amount: entry.balance, currency: entry.currency }} />
      </strong>
    </div>
  )
}
