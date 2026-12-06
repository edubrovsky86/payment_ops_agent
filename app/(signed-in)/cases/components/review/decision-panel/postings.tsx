'use client'

import { MoneyText } from '../../../../../components/money-text'
import { PostingDirection } from '../decision-summary/posting-lines'

import type { PostingLine } from '../decision-summary/posting-lines'

/** Words for each side of a posting. */
const DIRECTION_LABEL: Record<PostingDirection, string> = {
  [PostingDirection.Leaves]: 'Leaves',
  [PostingDirection.Enters]: 'Enters',
}

/** What leaves which account and what enters which. */
export function Postings({ postings }: { postings: readonly PostingLine[] }) {
  return (
    <dl aria-label="What the fix posts" className="grid grid-cols-postings gap-x-3 gap-y-1 border-y border-border py-3">
      {postings.map((line) => (
        <div key={`${line.direction}-${line.account}`} className="col-span-3 grid grid-cols-subgrid">
          <dt className="text-muted">{DIRECTION_LABEL[line.direction]}</dt>
          <dd>{line.account}</dd>
          <dd className="text-end">
            <MoneyText money={{ amount: line.amount, currency: line.currency }} />
          </dd>
        </div>
      ))}
    </dl>
  )
}
