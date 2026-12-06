import { MoneyText } from '../../../../../components/MoneyText'
import { PostingDirection, type PostingLine } from '../decision-summary/postingLines'

/** Words for each side of a posting. */
const DIRECTION_LABEL: Readonly<Record<PostingDirection, string>> = {
  [PostingDirection.Leaves]: 'Leaves',
  [PostingDirection.Enters]: 'Enters',
}

/** One side of the posting: whether the money leaves or enters, the account, and the amount. */
export function PostingRow({ line }: { line: PostingLine }) {
  const direction = DIRECTION_LABEL[line.direction]

  return (
    <div className="col-span-3 grid grid-cols-subgrid">
      <dt className="text-muted">{direction}</dt>
      <dd>{line.account}</dd>
      <dd className="text-end">
        <MoneyText money={line} />
      </dd>
    </div>
  )
}
