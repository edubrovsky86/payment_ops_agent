import { MoneyText } from '../../../components/MoneyText'

import type { Money } from '../../../../contract/money/money'

/**
 * One ledger entry: the account and its amount (negative leaves the account, positive enters it). When both don't fit
 * on one line (a phone), the amount wraps below, still right-aligned.
 */
export function EntryLine({ account, money }: { account: string; money: Money }) {
  return (
    <li className="flex max-w-md flex-wrap justify-between gap-x-4">
      <span className="min-w-0 wrap-anywhere">{account}</span>
      <span className="ms-auto">
        <MoneyText money={money} />
      </span>
    </li>
  )
}
