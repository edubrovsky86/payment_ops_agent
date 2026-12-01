import type { OverviewResponse } from '../../../../contract/api'
import { MoneyText } from '../../../components/MoneyText'
import { RAIL_LABEL } from '../../../components/ledgerLabels'

/** The suspense balance of one rail. */
export function SuspenseBalanceCard({ entry }: { entry: OverviewResponse['suspense'][number] }) {
  return (
    <div className="flex min-w-56 flex-col gap-1 rounded-md border border-border bg-surface p-4">
      <span className="text-sm text-muted">
        {RAIL_LABEL[entry.rail]} suspense ({entry.currency})
      </span>
      <strong className="text-xl">
        <MoneyText money={{ amount: entry.balance, currency: entry.currency }} />
      </strong>
    </div>
  )
}
